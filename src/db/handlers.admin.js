// Administración: reglas editables, alta de personal, cierres de caja y propuestas con decisión.
// Los cierres y movimientos confirmados no se reescriben: una corrección aprobada crea un ajuste vinculado.
import { DomainError } from './store.js'
import { hashPassword } from './seed.js'
import { newId } from '../engine/hash.js'
import { toMs, iso, startOfDay, addDays, formatDate } from '../engine/clock.js'
import { EDITABLE_RULES, CERTIFICATIONS, ROLES } from '../engine/catalog.js'
import { clean, invalid, find, snapshot } from './booking.js'

const DIR = ['direccion']
const FRONT = ['recepcion', 'direccion']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Aplica el cambio de una propuesta aprobada. Verifica que el registro siga en la revisión de partida. */
function applyProposal(db, ctx, prop) {
  if (prop.type === 'price.change') {
    const svc = find(db.services, prop.entityId, 'la prestación')
    const from = toMs(prop.changes.validFrom)
    if (startOfDay(from) < startOfDay(ctx.now)) throw new DomainError('PROPOSAL_EXPIRED', `La vigencia propuesta (${formatDate(from)}) ya pasó. Rechazala y pedí una propuesta nueva.`)
    if (db.prices.some((p) => p.serviceId === svc.id && p.validFrom === iso(startOfDay(from)))) throw new DomainError('PRICE_EXISTS', 'Ya hay un precio con esa vigencia.')
    const price = { id: newId('pr'), serviceId: svc.id, amount: prop.changes.amount.to, validFrom: iso(startOfDay(from)), createdBy: ctx.actor.id, createdAt: ctx.nowIso, proposalId: prop.id }
    db.prices.push(price)
    ctx.emit('price', price.id, null, { amount: price.amount, validFrom: price.validFrom }, `Precio aprobado por propuesta ${prop.id}`)
    return { priceId: price.id }
  }
  if (prop.type === 'patient.reassign') {
    const patient = find(db.patients, prop.entityId, 'el paciente')
    if (patient.rev !== prop.baseRev) throw new DomainError('STALE_REVISION', `El paciente cambió desde que se hizo la propuesta (revisión ${patient.rev}, la propuesta partía de la ${prop.baseRev}). Rechazala y pedí una nueva.`)
    const before = snapshot(patient, ['professionalId', 'rev'])
    patient.professionalId = prop.changes.professionalId.to
    patient.rev += 1
    ctx.emit('patient', patient.id, before, snapshot(patient, ['professionalId', 'rev']), `Reasignación aprobada por propuesta ${prop.id}`, prop.reason)
    return { patientId: patient.id }
  }
  if (prop.type === 'closure.adjust') {
    const closure = find(db.closures, prop.entityId, 'el cierre')
    if (closure.rev !== prop.baseRev) throw new DomainError('STALE_REVISION', `El cierre cambió desde que se hizo la propuesta (revisión ${closure.rev}). Rechazala y pedí una nueva.`)
    const adj = { id: newId('aj'), amount: prop.changes.amount, concept: prop.changes.concept, proposalId: prop.id, createdAt: ctx.nowIso, approvedBy: ctx.actor.id }
    const before = { adjustments: closure.adjustments.length, rev: closure.rev }
    closure.adjustments.push(adj) // el total original del cierre no se toca
    closure.rev += 1
    ctx.emit('closure', closure.id, before, { adjustments: closure.adjustments.length, rev: closure.rev, adjustmentId: adj.id }, `Ajuste vinculado al cierre del ${formatDate(closure.date)}`, prop.reason)
    return { adjustmentId: adj.id }
  }
  throw new DomainError('UNKNOWN_PROPOSAL', 'Tipo de propuesta desconocido.')
}

export const adminHandlers = {
  /* Reglas editables. Rigen para los cálculos nuevos; los cargos ya registrados conservan su importe. */
  'settings.update': {
    roles: DIR, entity: 'settings',
    run(db, ctx) {
      const s = db.settings
      ctx.expectRev(s, 'configuración')
      const f = {}
      const next = {}
      for (const [k, r] of Object.entries(EDITABLE_RULES)) {
        const v = Number(ctx.data[k] ?? s[k])
        if (!Number.isInteger(v) || v < r.min || v > r.max) f[k] = `${r.label}: entre ${r.min} y ${r.max} ${r.unit}.`
        next[k] = v
      }
      if (Object.keys(f).length) invalid(f)
      const before = { ...s }
      Object.assign(s, next)
      s.rev += 1
      ctx.emit('settings', 'settings', before, { ...s }, 'Reglas actualizadas', clean(ctx.data.reason, 200) || null)
      return { entityId: 'settings', rev: s.rev }
    },
  },

  /* Alta de personal con rol y certificaciones. El rol solo lo asigna dirección (nunca un formulario público). */
  'staff.create': {
    roles: DIR, entity: 'user',
    run(db, ctx) {
      const d = ctx.data
      const email = clean(d.email, 120).toLowerCase()
      const f = {}
      if (clean(d.name, 80).length < 5) f.name = 'Escribí nombre y apellido.'
      if (!EMAIL_RE.test(email)) f.email = 'Revisá el correo.'
      else if (db.users.some((u) => u.email === email)) f.email = 'Ya hay una cuenta con ese correo.'
      if (!['profesional', 'recepcion', 'direccion'].includes(d.role)) f.role = 'Elegí un rol del equipo.'
      if (typeof d.password !== 'string' || d.password.length < 8) f.password = 'Contraseña inicial de al menos 8 caracteres.'
      const certs = (d.certifications || []).filter((c) => CERTIFICATIONS[c])
      if (['profesional', 'direccion'].includes(d.role) && clean(d.title, 60).length < 3) f.title = 'Escribí el título profesional.'
      if (Object.keys(f).length) invalid(f)
      const user = { id: newId('u'), email, role: d.role, name: clean(d.name, 80), passwordHash: hashPassword(d.password), createdAt: ctx.nowIso, createdBy: ctx.actor.id }
      db.users.push(user)
      let pro = null
      if (['profesional', 'direccion'].includes(d.role)) {
        pro = { id: newId('pro'), userId: user.id, name: user.name, title: clean(d.title, 60), focus: clean(d.focus, 100) || '', certifications: certs, color: 'verde', rev: 1 }
        db.professionals.push(pro)
      }
      ctx.emit('user', user.id, null, { role: user.role, certifications: certs }, `Alta de ${ROLES[user.role].toLowerCase()}: ${user.name}`)
      return { entityId: user.id, professionalId: pro?.id ?? null }
    },
  },

  'staff.update_certs': {
    roles: DIR, entity: 'professional',
    run(db, ctx) {
      const pro = find(db.professionals, ctx.cmd.entityId, 'el profesional')
      ctx.expectRev(pro, 'perfil profesional')
      const certs = (ctx.data.certifications || []).filter((c) => CERTIFICATIONS[c])
      const before = snapshot(pro, ['certifications', 'rev'])
      pro.certifications = certs
      pro.rev += 1
      ctx.emit('professional', pro.id, before, snapshot(pro, ['certifications', 'rev']), `Certificaciones de ${pro.name} actualizadas`)
      return { entityId: pro.id, rev: pro.rev }
    },
  },

  /* Cierre de caja de un día: instantánea de los cobros válidos de ese día. Uno por día; no se borra. */
  'closure.create': {
    roles: FRONT, entity: 'closure',
    run(db, ctx) {
      const day = startOfDay(toMs(ctx.data.date))
      if (!Number.isFinite(day)) invalid({ date: 'Elegí el día a cerrar.' })
      if (day > startOfDay(ctx.now)) invalid({ date: 'No se puede cerrar un día futuro.' })
      if (db.closures.some((c) => startOfDay(toMs(c.date)) === day)) throw new DomainError('CLOSURE_EXISTS', `El ${formatDate(day)} ya tiene cierre. Si hay una diferencia, cargá una propuesta de ajuste.`)
      const moves = db.movements.filter((m) => m.kind === 'cobro' && !m.voided && toMs(m.at) >= day && toMs(m.at) < addDays(day, 1))
      const closure = { id: newId('cie'), date: iso(day), movementIds: moves.map((m) => m.id), count: moves.length, total: moves.reduce((s, m) => s + m.amount, 0), closedBy: ctx.actor.id, closedAt: ctx.nowIso, rev: 1, adjustments: [] }
      db.closures.push(closure)
      ctx.emit('closure', closure.id, null, { total: closure.total, count: closure.count }, `Cierre de caja del ${formatDate(day)}`)
      return { entityId: closure.id, total: closure.total, count: closure.count }
    },
  },

  /* Propuesta de cambio: identifica registro y revisión de partida, cambios, motivo y creador. */
  'proposal.create': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'proposal',
    run(db, ctx) {
      const d = ctx.data
      const reason = clean(d.reason, 300)
      if (reason.length < 5) invalid({ reason: 'Escribí el motivo de la propuesta.' })
      let prop
      if (d.type === 'closure.adjust') {
        const closure = find(db.closures, d.entityId, 'el cierre')
        const amount = Number(d.amount)
        if (!Number.isInteger(amount) || amount === 0) invalid({ amount: 'El ajuste es un importe entero distinto de cero (negativo si falta dinero).' })
        prop = { type: d.type, entity: 'closure', entityId: closure.id, baseRev: closure.rev, baseRecordId: closure.id, changes: { amount, concept: clean(d.concept, 120) || 'Ajuste de caja' } }
      } else if (d.type === 'price.change') {
        const svc = find(db.services, d.entityId, 'la prestación')
        const amount = Number(d.amount)
        const from = toMs(d.validFrom)
        if (!Number.isInteger(amount) || amount <= 0) invalid({ amount: 'Precio en pesos enteros.' })
        if (!Number.isFinite(from) || startOfDay(from) < startOfDay(ctx.now)) invalid({ validFrom: 'La vigencia tiene que ser de hoy en adelante.' })
        const current = db.prices.filter((p) => p.serviceId === svc.id && toMs(p.validFrom) <= ctx.now).sort((a, b) => toMs(b.validFrom) - toMs(a.validFrom))[0]
        prop = { type: d.type, entity: 'service', entityId: svc.id, baseRev: svc.rev, baseRecordId: current?.id || null, changes: { amount: { from: current?.amount ?? null, to: amount }, validFrom: iso(startOfDay(from)) } }
      } else {
        throw new DomainError('UNKNOWN_PROPOSAL', 'Tipo de propuesta no disponible.')
      }
      const row = { id: newId('prop'), ...prop, reason, createdBy: ctx.actor.id, createdAt: ctx.nowIso, status: 'pendiente', decidedBy: null, decidedAt: null, decisionNote: null }
      db.proposals.push(row)
      ctx.emit('proposal', row.id, null, { status: 'pendiente', type: row.type }, 'Propuesta creada', reason)
      return { entityId: row.id }
    },
  },

  /* Decisión de dirección. Quien decide no puede ser quien propuso. Aprobar aplica el cambio en la misma transacción. */
  'proposal.decide': {
    roles: DIR, entity: 'proposal',
    run(db, ctx) {
      const prop = find(db.proposals, ctx.cmd.entityId, 'la propuesta')
      if (prop.status !== 'pendiente') throw new DomainError('ALREADY_DECIDED', `La propuesta ya fue ${prop.status}.`)
      if (prop.createdBy === ctx.actor.id) throw new DomainError('SAME_ACTOR', 'La propuesta la tiene que decidir alguien distinto de quien la creó.')
      const approve = ctx.data.decision === 'aprobar'
      const note = clean(ctx.data.note, 300)
      if (!approve && note.length < 5) invalid({ note: 'Explicá por qué se rechaza.' })
      const effect = approve ? applyProposal(db, ctx, prop) : null
      const before = { status: prop.status }
      prop.status = approve ? 'aprobada' : 'rechazada'
      prop.decidedBy = ctx.actor.id
      prop.decidedAt = ctx.nowIso
      prop.decisionNote = note || null
      prop.effect = effect
      ctx.emit('proposal', prop.id, before, { status: prop.status, effect }, approve ? 'Propuesta aprobada' : 'Propuesta rechazada', note || prop.reason)
      return { entityId: prop.id, status: prop.status, effect }
    },
  },
}
