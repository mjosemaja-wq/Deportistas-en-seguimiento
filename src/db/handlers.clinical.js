// Operaciones clínicas: apertura de ficha (con registro), datos del paciente, temporada, asignación,
// historia por secciones, notas internas, mediciones versionadas, planes, interconsultas y seguimiento online.
// Reglas de acceso: la escritura clínica exige acceso total (profesional asignado o dirección);
// la interconsulta da solo lectura. Recepción nunca toca la historia clínica.
import { DomainError } from './store.js'
import { newId } from '../engine/hash.js'
import { DAY, toMs, iso, formatDate } from '../engine/clock.js'
import { CONFIG, SEASONS, LEVELS, CURRENT_PLAN_STATES } from '../engine/catalog.js'
import { deriveMeasurement, validateMeasurement, SKINFOLDS, PERIMETERS, DIAMETERS } from '../engine/rules.js'
import { normalizePhone } from '../engine/phone.js'
import { clinicalAccess, professionalIdOf } from './policies.js'
import { clean, invalid, find, snapshot } from './booking.js'

const CLINICAL = ['direccion', 'profesional']
const PATIENT_KEYS = ['phone', 'sport', 'level', 'objective', 'city', 'birthYear', 'season', 'professionalId', 'status', 'rev']
const PLAN_KEYS = ['status', 'version', 'season', 'kcal', 'proteinGkg', 'choGkg', 'rev']
const HISTORY_SECTIONS = ['clinica', 'alimentaria', 'deportiva', 'entrenamiento']

function patientOf(db, id) { return find(db.patients, id, 'el paciente') }

/** Exige acceso clínico total (asignado o dirección). La interconsulta es solo lectura. */
function requireWrite(db, ctx, patient) {
  const acc = clinicalAccess(db, ctx.actor, patient, ctx.now)
  if (!acc || acc.level === 'portal') throw new DomainError('FORBIDDEN', 'No tenés acceso a la ficha de este paciente.')
  if (acc.level !== 'total') throw new DomainError('READ_ONLY', 'Tenés la ficha por interconsulta: es solo lectura.')
  return acc
}

const num = (x) => (x === '' || x === null || x === undefined ? undefined : Number(x))
function cleanValues(v = {}) {
  const pick = (obj, keys) => {
    const out = {}
    for (const k of keys) { const n = num(obj?.[k]); if (n !== undefined) out[k] = n }
    return Object.keys(out).length ? out : undefined
  }
  return {
    weightKg: num(v.weightKg), heightCm: num(v.heightCm), bioFatPct: num(v.bioFatPct),
    skinfolds: pick(v.skinfolds, SKINFOLDS), perimeters: pick(v.perimeters, PERIMETERS), diameters: pick(v.diameters, DIAMETERS),
  }
}

function checkMeasurementInput(db, ctx, m) {
  const f = validateMeasurement(m)
  if (Object.keys(f).length) invalid(f)
  if (m.protocol === 'pliegues') {
    const pro = db.professionals.find((p) => p.userId === ctx.actor.id)
    if (!pro?.certifications?.includes('antropometria'))
      throw new DomainError('CERT_REQUIRED', 'La antropometría con protocolo de pliegues solo la carga un profesional con la certificación en su perfil.')
  }
  if (m.protocol === 'pliegues' || m.protocol === 'bioimpedancia') {
    const appt = m.appointmentId ? db.appointments.find((a) => a.id === m.appointmentId) : null
    if (appt?.modality === 'online') throw new DomainError('NOT_ONLINE', 'La antropometría y la bioimpedancia no se pueden hacer en un turno online.')
  }
}

export const clinicalHandlers = {
  /* Apertura de ficha: valida el acceso en la base y deja registro con usuario y hora. */
  'chart.open': {
    roles: CLINICAL, entity: 'patient',
    run(db, ctx) {
      const patient = patientOf(db, ctx.cmd.entityId)
      const acc = clinicalAccess(db, ctx.actor, patient, ctx.now)
      if (!acc) throw new DomainError('FORBIDDEN', 'No tenés acceso a esta ficha: no es un paciente asignado ni te la compartieron (o la interconsulta venció).')
      const log = { id: newId('acc'), patientId: patient.id, userId: ctx.actor.id, at: ctx.nowIso, via: acc.via, shareId: acc.share?.id || null }
      db.accessLog.push(log)
      return { entityId: patient.id, accessId: log.id, level: acc.level, via: acc.via }
    },
  },

  /* Datos del paciente. Recepción y quien tenga acceso total. */
  'patient.update': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'patient',
    run(db, ctx) {
      const patient = patientOf(db, ctx.cmd.entityId)
      if (ctx.actor.role === 'profesional') requireWrite(db, ctx, patient)
      ctx.expectRev(patient, 'paciente')
      const d = ctx.data
      const f = {}
      if (d.phone !== undefined && !normalizePhone(d.phone)) f.phone = 'El celular tiene que tener 10 dígitos.'
      if (d.level && !LEVELS[d.level]) f.level = 'Nivel inválido.'
      if (d.sport !== undefined && !clean(d.sport, 60)) f.sport = 'Escribí el deporte.'
      if (d.birthYear && (Number(d.birthYear) < 1930 || Number(d.birthYear) > new Date(ctx.now).getFullYear() - 10)) f.birthYear = 'Revisá el año de nacimiento.'
      if (Object.keys(f).length) invalid(f)
      const before = snapshot(patient, PATIENT_KEYS)
      if (d.phone !== undefined) patient.phone = normalizePhone(d.phone)
      for (const k of ['sport', 'objective', 'city']) if (d[k] !== undefined) patient[k] = clean(d[k], 200) || null
      if (d.level !== undefined) patient.level = d.level || null
      if (d.birthYear !== undefined) patient.birthYear = d.birthYear ? Number(d.birthYear) : null
      patient.rev += 1
      ctx.emit('patient', patient.id, before, snapshot(patient, PATIENT_KEYS), 'Datos del paciente actualizados')
      return { entityId: patient.id, rev: patient.rev }
    },
  },

  /* Cambio de período de temporada: el plan vigente queda «A revisar» hasta que se publique uno nuevo. */
  'patient.set_season': {
    roles: CLINICAL, entity: 'patient',
    run(db, ctx) {
      const patient = patientOf(db, ctx.cmd.entityId)
      requireWrite(db, ctx, patient)
      ctx.expectRev(patient, 'paciente')
      const season = ctx.data.season || null
      if (season && !SEASONS[season]) invalid({ season: 'Elegí un período válido.' })
      if (season === patient.season) throw new DomainError('NO_CHANGE', 'El paciente ya está en ese período.')
      const before = snapshot(patient, PATIENT_KEYS)
      patient.season = season
      patient.rev += 1
      ctx.emit('patient', patient.id, before, snapshot(patient, PATIENT_KEYS), `Período de temporada: ${season ? SEASONS[season] : 'sin período'}`)
      const plan = db.plans.find((p) => p.patientId === patient.id && p.status === 'Publicado')
      if (plan) {
        const pb = snapshot(plan, PLAN_KEYS)
        plan.status = 'A revisar'
        plan.reviewReason = `Cambio de período a ${season ? SEASONS[season] : 'sin período'}`
        plan.rev += 1
        ctx.emit('plan', plan.id, pb, snapshot(plan, PLAN_KEYS), 'Plan vigente marcado «A revisar» por cambio de período')
      }
      return { entityId: patient.id, rev: patient.rev, planMarked: !!plan }
    },
  },

  /* Asignación del paciente a un profesional: solo dirección. */
  'patient.assign': {
    roles: ['direccion'], entity: 'patient',
    run(db, ctx) {
      const patient = patientOf(db, ctx.cmd.entityId)
      ctx.expectRev(patient, 'paciente')
      const pro = find(db.professionals, ctx.data.professionalId, 'el profesional')
      if (pro.id === patient.professionalId) throw new DomainError('NO_CHANGE', 'Ya está asignado a ese profesional.')
      const before = snapshot(patient, PATIENT_KEYS)
      patient.professionalId = pro.id
      patient.rev += 1
      ctx.emit('patient', patient.id, before, snapshot(patient, PATIENT_KEYS), `Asignado a ${pro.name}`, clean(ctx.data.reason, 200) || null)
      return { entityId: patient.id, rev: patient.rev }
    },
  },

  /* Historia y anamnesis por secciones: cada guardado es una versión nueva; las anteriores se conservan. */
  'history.save': {
    roles: CLINICAL, entity: 'history',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const current = db.history.find((h) => h.patientId === patient.id && h.status === 'vigente')
      const currentVersion = current?.version || 0
      if (ctx.cmd.expectedRev !== currentVersion)
        throw new DomainError('STALE_REVISION', `La historia cambió mientras la editabas (vigente: versión ${currentVersion}, la tuya partía de la ${ctx.cmd.expectedRev}). Actualizá para ver la versión actual; no se guardó nada.`)
      const content = Object.fromEntries(HISTORY_SECTIONS.map((k) => [k, clean(ctx.data.content?.[k], 2000)]))
      if (!Object.values(content).some(Boolean)) invalid({ content: 'Completá al menos una sección.' })
      if (current) { current.status = 'histórica'; current.supersededAt = ctx.nowIso }
      const row = { id: newId('his'), patientId: patient.id, version: currentVersion + 1, status: 'vigente', authorId: ctx.actor.id, createdAt: ctx.nowIso, content, rev: 1 }
      db.history.push(row)
      ctx.emit('history', row.id, current ? { version: current.version } : null, { version: row.version }, `Historia clínica versión ${row.version}`)
      return { entityId: row.id, version: row.version }
    },
  },

  /* Nota interna: la ve el equipo con acceso, nunca el paciente. */
  'note.add': {
    roles: CLINICAL, entity: 'note',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const text = clean(ctx.data.text, 1000)
      if (text.length < 3) invalid({ text: 'Escribí la nota.' })
      const note = { id: newId('not'), patientId: patient.id, authorId: ctx.actor.id, createdAt: ctx.nowIso, text, internal: true }
      db.notes.push(note)
      ctx.emit('note', note.id, null, { internal: true }, 'Nota interna agregada')
      return { entityId: note.id }
    },
  },

  /* Medición nueva: valores cargados con fecha, unidad y autor; los derivados se calculan acá. Sin recomendaciones. */
  'measurement.add': {
    roles: CLINICAL, entity: 'measurement',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const takenAt = toMs(ctx.data.takenAt || ctx.now)
      if (!Number.isFinite(takenAt) || takenAt > ctx.now) invalid({ takenAt: 'La fecha de la medición no puede ser futura.' })
      const m = {
        id: newId('med'), version: 1, status: 'vigente', supersedes: null, supersededBy: null, patientId: patient.id,
        appointmentId: ctx.data.appointmentId || null, takenAt: iso(takenAt), protocol: ctx.data.protocol,
        units: { peso: 'kg', talla: 'cm', pliegues: 'mm', perimetros: 'cm', diametros: 'cm', grasa: '%' },
        values: cleanValues(ctx.data.values), authorId: ctx.actor.id, createdAt: ctx.nowIso, selfReported: !!ctx.data.selfReported, correctionReason: null, rev: 1,
      }
      m.groupId = m.id
      checkMeasurementInput(db, ctx, m)
      m.derived = deriveMeasurement(m)
      db.measurements.push(m)
      ctx.emit('measurement', m.id, null, { version: 1, derived: m.derived }, `Medición ${m.protocol} del ${formatDate(m.takenAt)}`)
      return { entityId: m.id, derived: m.derived }
    },
  },

  /*
   * Corrección de una medición: crea una versión nueva y deja la anterior identificada como «corregida».
   * No toca planes ni cobros y no genera ninguna indicación automática.
   */
  'measurement.correct': {
    roles: CLINICAL, entity: 'measurement',
    run(db, ctx) {
      const old = find(db.measurements, ctx.cmd.entityId, 'la medición')
      const patient = patientOf(db, old.patientId)
      requireWrite(db, ctx, patient)
      if (old.status !== 'vigente') throw new DomainError('STALE_REVISION', 'Esa versión ya fue corregida. Abrí la versión vigente para corregirla.')
      if (ctx.cmd.expectedRev !== old.version) throw new DomainError('STALE_REVISION', `La medición cambió (vigente: versión ${old.version}). Actualizá; no se guardó nada.`)
      const reason = clean(ctx.data.reason, 300)
      if (reason.length < 5) invalid({ reason: 'Escribí el motivo de la corrección.' })
      const m = {
        ...old, id: newId('med'), version: old.version + 1, status: 'vigente', supersedes: old.id, supersededBy: null,
        protocol: ctx.data.protocol || old.protocol, values: cleanValues(ctx.data.values), authorId: ctx.actor.id, createdAt: ctx.nowIso, correctionReason: reason, rev: 1,
      }
      checkMeasurementInput(db, ctx, m)
      m.derived = deriveMeasurement(m)
      if (JSON.stringify(m.values) === JSON.stringify(old.values) && m.protocol === old.protocol) throw new DomainError('NO_CHANGE', 'No cambiaste ningún valor.')
      old.status = 'corregida'
      old.supersededBy = m.id
      db.measurements.push(m)
      ctx.emit('measurement', m.id, { id: old.id, version: old.version, values: old.values, derived: old.derived }, { id: m.id, version: m.version, values: m.values, derived: m.derived },
        `Medición corregida: versión ${old.version} → ${m.version}`, reason)
      return { entityId: m.id, version: m.version, previousId: old.id }
    },
  },

  /* Borrador del plan (uno por paciente). Los valores los decide el profesional. */
  'plan.save_draft': {
    roles: CLINICAL, entity: 'plan',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const d = ctx.data
      const f = {}
      const kcal = Number(d.kcal); const prot = Number(d.proteinGkg); const cho = Number(d.choGkg)
      if (clean(d.title, 100).length < 3) f.title = 'Escribí el título del plan.'
      if (d.season && !SEASONS[d.season]) f.season = 'Período inválido.'
      if (!(kcal >= 800 && kcal <= 6000)) f.kcal = 'La energía diaria va de 800 a 6000 kcal.'
      if (!(prot >= 0.5 && prot <= 3.5)) f.proteinGkg = 'Proteína entre 0,5 y 3,5 g/kg.'
      if (!(cho >= 1 && cho <= 12)) f.choGkg = 'Carbohidratos entre 1 y 12 g/kg.'
      const meals = (d.meals || []).map((m) => ({ name: clean(m.name, 40), time: clean(m.time, 10), description: clean(m.description, 400) })).filter((m) => m.name && m.description)
      if (!meals.length) f.meals = 'Cargá al menos una comida en la plantilla.'
      if (Object.keys(f).length) invalid(f)
      const values = { title: clean(d.title, 100), season: d.season || null, kcal: Math.round(kcal), proteinGkg: Math.round(prot * 10) / 10, choGkg: Math.round(cho * 10) / 10, meals, patientMessage: clean(d.patientMessage, 400) || null }
      let draft = db.plans.find((p) => p.patientId === patient.id && p.status === 'Borrador')
      if (draft) {
        ctx.expectRev(draft, 'borrador')
        const before = snapshot(draft, PLAN_KEYS)
        Object.assign(draft, values, { authorId: ctx.actor.id })
        draft.rev += 1
        ctx.emit('plan', draft.id, before, snapshot(draft, PLAN_KEYS), 'Borrador del plan actualizado')
      } else {
        const last = Math.max(0, ...db.plans.filter((p) => p.patientId === patient.id).map((p) => p.version))
        draft = { id: newId('plan'), patientId: patient.id, version: last + 1, status: 'Borrador', ...values, sections: null, authorId: ctx.actor.id, createdAt: ctx.nowIso, publishedAt: null, archivedAt: null, reviewReason: null, rev: 1 }
        db.plans.push(draft)
        ctx.emit('plan', draft.id, null, snapshot(draft, PLAN_KEYS), `Borrador del plan versión ${draft.version}`)
      }
      return { entityId: draft.id, rev: draft.rev, version: draft.version }
    },
  },

  /* Publicar: el borrador pasa a Publicado y la versión vigente anterior queda Histórica. Todo junto. */
  'plan.publish': {
    roles: CLINICAL, entity: 'plan',
    run(db, ctx) {
      const draft = find(db.plans, ctx.cmd.entityId, 'el borrador')
      const patient = patientOf(db, draft.patientId)
      requireWrite(db, ctx, patient)
      ctx.expectRev(draft, 'borrador')
      if (draft.status !== 'Borrador') throw new DomainError('INVALID_TRANSITION', 'Solo se publica un borrador.')
      const current = db.plans.filter((p) => p.patientId === patient.id && CURRENT_PLAN_STATES.includes(p.status))
      for (const c of current) {
        const cb = snapshot(c, PLAN_KEYS)
        c.status = 'Histórico'
        c.archivedAt = ctx.nowIso
        c.rev += 1
        ctx.emit('plan', c.id, cb, snapshot(c, PLAN_KEYS), `Plan versión ${c.version} pasa a histórico`)
      }
      ctx.fault('after-archive')
      const before = snapshot(draft, PLAN_KEYS)
      draft.status = 'Publicado'
      draft.publishedAt = ctx.nowIso
      draft.rev += 1
      ctx.emit('plan', draft.id, before, snapshot(draft, PLAN_KEYS), `Plan versión ${draft.version} publicado al portal`)
      return { entityId: draft.id, rev: draft.rev, archived: current.map((c) => c.id) }
    },
  },

  /* Interconsulta: lectura de la ficha para otro profesional durante 7 días (configurable). */
  'share.create': {
    roles: CLINICAL, entity: 'share',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const to = find(db.professionals, ctx.data.toProfessionalId, 'el profesional')
      if (to.id === patient.professionalId) invalid({ toProfessionalId: 'Ese profesional ya tiene asignado al paciente.' })
      if (to.userId === ctx.actor.id) invalid({ toProfessionalId: 'No podés compartirte la ficha a vos.' })
      const reason = clean(ctx.data.reason, 200)
      if (reason.length < 5) invalid({ reason: 'Escribí el motivo de la interconsulta.' })
      if (db.shares.some((s) => s.patientId === patient.id && s.toProfessionalId === to.id && !s.revokedAt && toMs(s.expiresAt) > ctx.now))
        throw new DomainError('SHARE_EXISTS', `${to.name} ya tiene una interconsulta vigente para este paciente.`)
      const share = {
        id: newId('sh'), patientId: patient.id, fromProfessionalId: professionalIdOf(db, ctx.actor) || patient.professionalId, toProfessionalId: to.id, reason,
        createdAt: ctx.nowIso, expiresAt: iso(ctx.now + CONFIG.shareDays * DAY), revokedAt: null, createdBy: ctx.actor.id,
      }
      db.shares.push(share)
      ctx.emit('share', share.id, null, { toProfessionalId: to.id, expiresAt: share.expiresAt }, `Interconsulta con ${to.name} hasta el ${formatDate(share.expiresAt)}`, reason)
      return { entityId: share.id, expiresAt: share.expiresAt }
    },
  },

  'share.revoke': {
    roles: CLINICAL, entity: 'share',
    run(db, ctx) {
      const share = find(db.shares, ctx.cmd.entityId, 'la interconsulta')
      if (share.revokedAt || toMs(share.expiresAt) <= ctx.now) throw new DomainError('NOT_ACTIVE', 'La interconsulta ya no está vigente.')
      if (ctx.actor.role !== 'direccion' && share.createdBy !== ctx.actor.id) throw new DomainError('FORBIDDEN', 'Solo quien la creó o dirección puede revocarla.')
      share.revokedAt = ctx.nowIso
      ctx.emit('share', share.id, { revokedAt: null }, { revokedAt: share.revokedAt }, 'Interconsulta revocada')
      return { entityId: share.id }
    },
  },

  /* Seguimiento online: videollamada con enlace pegado a mano, plan enviado por descarga o nota remota con fecha. */
  'followup.add': {
    roles: CLINICAL, entity: 'followup',
    run(db, ctx) {
      const patient = patientOf(db, ctx.data.patientId)
      requireWrite(db, ctx, patient)
      const kind = ctx.data.kind
      const f = {}
      if (!['videollamada', 'plan_enviado', 'nota'].includes(kind)) f.kind = 'Elegí el tipo de registro.'
      const text = clean(ctx.data.text, 1000)
      const link = clean(ctx.data.link, 300)
      if (kind === 'videollamada' && !/^https?:\/\//.test(link)) f.link = 'Pegá el enlace de la videollamada (empieza con https://).'
      if (kind === 'nota' && text.length < 3) f.text = 'Escribí la nota de seguimiento.'
      const date = toMs(ctx.data.date || ctx.now)
      if (!Number.isFinite(date)) f.date = 'Elegí la fecha.'
      if (Object.keys(f).length) invalid(f)
      const row = { id: newId('seg'), patientId: patient.id, kind, date: iso(date), text: text || null, link: link || null, appointmentId: ctx.data.appointmentId || null, planId: ctx.data.planId || null, authorId: ctx.actor.id, createdAt: ctx.nowIso }
      db.followups.push(row)
      ctx.emit('followup', row.id, null, { kind }, `Seguimiento online: ${kind}`)
      return { entityId: row.id }
    },
  },
}
