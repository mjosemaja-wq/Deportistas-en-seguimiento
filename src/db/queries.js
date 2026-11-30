// Lecturas filtradas por rol. La UI solo usa estas funciones (equivalente a consultas con RLS).
import { toMs, startOfDay, MIN } from '../engine/clock.js'
import {
  requestStatus, msUntilDue, priceAt, daySlots, findConflicts, firstFreeRoom, isWithinBusinessHours, balanceOf,
  blocksAsBusy, appointmentBalance, cancellationFee, depositAmount, diffMeasurements, needsFollowUp,
} from '../engine/rules.js'
import { CURRENT_PLAN_STATES } from '../engine/catalog.js'
import { canManageRequests, canReadPatientAdmin, clinicalAccess, professionalIdOf } from './policies.js'

const FRONT = (u) => u?.role === 'recepcion' || u?.role === 'direccion'

/** Vista pública de prestaciones activas: solo nombre, duración, modalidad y precio vigente. */
export function publicServices(db, nowMs) {
  return db.services.filter((s) => s.active !== false)
    .map((s) => ({ name: s.name, duration: s.duration, modality: s.modality, price: priceAt(db.prices, s.id, nowMs)?.amount ?? null }))
}

/** Equipo para el sitio público: sin datos de contacto. */
export const publicTeam = (db) => db.professionals.map(({ name, title, focus, certifications }) => ({ name, title, focus, certifications }))

export function listRequests(db, u, nowMs) {
  if (!canManageRequests(u)) return []
  return db.requests
    .map((r) => ({ ...r, displayStatus: requestStatus(r, nowMs), dueInMs: msUntilDue(r, nowMs) }))
    .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt))
}

export function requestCounts(rows) {
  const c = { Nueva: 0, Contactada: 0, Agendada: 0, Vencida: 0, Descartada: 0 }
  for (const r of rows) c[r.displayStatus]++
  return c
}

const proName = (db, id) => db.professionals.find((p) => p.id === id)?.name || 'Sin asignar'
const roomName = (db, id) => db.rooms.find((r) => r.id === id)?.name || null
export const serviceById = (db, id) => db.services.find((s) => s.id === id)

export function listPatients(db, u, nowMs) {
  return db.patients
    .filter((p) => canReadPatientAdmin(db, u, p, nowMs))
    .map((p) => {
      const next = db.appointments
        .filter((a) => a.patientId === p.id && ['Reservado', 'Confirmado'].includes(a.status) && toMs(a.start) > nowMs)
        .sort((a, b) => toMs(a.start) - toMs(b.start))[0] || null
      const viaShare = u.role === 'profesional' && p.professionalId !== professionalIdOf(db, u)
      return {
        ...p,
        professionalName: proName(db, p.professionalId),
        nextAppointment: next ? { ...next, serviceName: serviceById(db, next.serviceId)?.name } : null,
        balance: FRONT(u) ? balanceOf(db.movements, p.id).balance : null,
        viaShare,
        clinical: !!clinicalAccess(db, u, p, nowMs) && u.role !== 'paciente',
        followUpPending: u.role === 'recepcion' ? null : needsFollowUp(p, db.measurements, nowMs),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/* ───────────── Agenda ───────────── */

/** Todo lo que ocupa agenda: turnos y bloqueos vigentes. */
export const busyOf = (db) => [...db.appointments, ...blocksAsBusy(db.blocks)]

/** Horarios libres de un día para una prestación y un profesional (respeta bloqueos y horario de consultorios). */
export function freeSlots(db, { serviceId, professionalId, dayMs, nowMs, ignoreId }) {
  const s = serviceById(db, serviceId)
  if (!s || !professionalId) return []
  const busy = busyOf(db).filter((a) => a.id !== ignoreId)
  return daySlots(startOfDay(dayMs), s.duration).filter((start) => {
    if (start <= nowMs) return false
    const end = start + s.duration * MIN
    if (!isWithinBusinessHours(start, s.duration)) return false
    const roomId = s.modality === 'presencial' ? firstFreeRoom(db.rooms, busy, start, end)?.id : null
    if (s.modality === 'presencial' && !roomId) return false
    const c = findConflicts(busy, { professionalId, roomId, start, end })
    return !c.professional && !c.room
  })
}

/** Datos para mostrar un turno. Si el usuario no puede ver al paciente, se muestra «Ocupado». */
function apptView(db, u, a, nowMs) {
  const patient = db.patients.find((p) => p.id === a.patientId)
  const visible = canReadPatientAdmin(db, u, patient, nowMs)
  const s = serviceById(db, a.serviceId)
  return {
    ...a,
    visible,
    patientName: visible ? patient?.name : 'Ocupado',
    patientPhone: visible ? patient?.phone : null,
    serviceName: visible ? s?.name : 'Turno',
    serviceKind: s?.kind,
    duration: s?.duration,
    professionalName: proName(db, a.professionalId),
    roomName: roomName(db, a.roomId) || (a.modality === 'online' ? 'Online' : '—'),
    depositPending: a.requiresDeposit && !a.depositMovementId,
    depositAmount: depositAmount(a),
    pending: visible && FRONT(u) ? appointmentBalance(db.movements, a.id).pending : null,
    videoLink: visible ? a.videoLink : null,
    prep: s?.prep || null,
  }
}

/** Turnos y bloqueos de un rango, listos para la grilla. */
export function agendaData(db, u, { from, to, nowMs }) {
  const inRange = (x) => toMs(x.start) < to && toMs(x.end) > from
  return {
    appointments: db.appointments.filter((a) => inRange(a) && a.status !== 'Reprogramado').map((a) => apptView(db, u, a, nowMs)),
    blocks: db.blocks.filter((b) => !b.liftedAt && inRange(b)).map((b) => ({ ...b, professionalName: b.professionalId ? proName(db, b.professionalId) : null, roomName: roomName(db, b.roomId) })),
  }
}

export function appointmentDetail(db, u, id, nowMs) {
  const a = db.appointments.find((x) => x.id === id)
  if (!a) return null
  const v = apptView(db, u, a, nowMs)
  if (!v.visible) return null
  return { ...v, cancelPreview: cancellationFee(a, nowMs) }
}

/* ───────────── Cuenta y cobros ───────────── */

/** Cuenta del paciente: prestaciones sin cobrar, cargos, cobros y saldo. */
export function patientAccount(db, u, patientId, nowMs) {
  const patient = db.patients.find((p) => p.id === patientId)
  const isOwn = u?.role === 'paciente' && patient?.userId === u.id
  if (!patient || !(FRONT(u) || isOwn)) return null
  const moves = db.movements.filter((m) => m.patientId === patientId).sort((a, b) => toMs(b.at) - toMs(a.at))
  const apptIds = [...new Set(moves.filter((m) => m.appointmentId).map((m) => m.appointmentId))]
  const pendingItems = apptIds.map((id) => {
    const a = db.appointments.find((x) => x.id === id)
    const bal = appointmentBalance(db.movements, id)
    return a && bal.pending > 0 ? { appointment: apptView(db, u, a, nowMs), ...bal } : null
  }).filter(Boolean).sort((a, b) => toMs(a.appointment.start) - toMs(b.appointment.start))
  const upcoming = db.appointments
    .filter((a) => a.patientId === patientId && ['Reservado', 'Confirmado'].includes(a.status) && toMs(a.start) > nowMs)
    .sort((a, b) => toMs(a.start) - toMs(b.start)).map((a) => apptView(db, u, a, nowMs))
  return {
    patient: { id: patient.id, name: patient.name, phone: patient.phone, professionalName: proName(db, patient.professionalId) },
    ...balanceOf(db.movements, patientId),
    pendingItems,
    movements: moves.map((m) => ({ ...m, voidedByName: m.voidedBy ? db.users.find((x) => x.id === m.voidedBy)?.name : null })),
    upcoming,
  }
}

/** Cobros (y anulaciones) de un período. Recepción y dirección. */
export function listPayments(db, u, { from, to }) {
  if (!FRONT(u)) return []
  return db.movements
    .filter((m) => m.kind === 'cobro' && toMs(m.at) >= from && toMs(m.at) < to)
    .map((m) => ({ ...m, patientName: db.patients.find((p) => p.id === m.patientId)?.name, professionalName: proName(db, m.professionalId) }))
    .sort((a, b) => toMs(b.at) - toMs(a.at))
}

/** Comprobante para reintegro: prestación, fecha y profesional. Solo el paciente dueño o recepción/dirección. */
export function receipt(db, u, movementId) {
  const m = db.movements.find((x) => x.id === movementId && x.kind === 'cobro')
  if (!m) return null
  const patient = db.patients.find((p) => p.id === m.patientId)
  const isOwn = u?.role === 'paciente' && patient?.userId === u.id
  if (!(FRONT(u) || isOwn)) return null
  const appt = db.appointments.find((a) => a.id === m.appointmentId)
  const s = serviceById(db, m.serviceId || appt?.serviceId)
  const pro = db.professionals.find((p) => p.id === (m.professionalId || appt?.professionalId))
  return {
    ...m,
    patientName: patient?.name,
    patientPhone: patient?.phone,
    serviceName: s?.name,
    serviceLine: s?.line,
    serviceDate: m.serviceDate || appt?.start,
    modality: appt?.modality,
    professionalName: pro?.name,
    professionalTitle: pro ? `${pro.title} · ${pro.focus}` : null,
    business: db.meta.business,
    actorName: db.users.find((x) => x.id === m.actorId)?.name,
  }
}

/* ───────────── Portal ───────────── */

export function portalSummary(db, u, nowMs) {
  const patient = db.patients.find((p) => p.userId === u?.id)
  if (!patient) return null
  const upcoming = db.appointments
    .filter((a) => a.patientId === patient.id && ['Reservado', 'Confirmado'].includes(a.status) && toMs(a.start) > nowMs)
    .sort((a, b) => toMs(a.start) - toMs(b.start))
    .map((a) => ({ ...apptView(db, u, a, nowMs), cancelPreview: cancellationFee(a, nowMs) }))
  const receipts = db.movements.filter((m) => m.patientId === patient.id && m.kind === 'cobro').sort((a, b) => toMs(b.at) - toMs(a.at))
  return {
    patient: { id: patient.id, name: patient.name, sport: patient.sport, objective: patient.objective, season: patient.season },
    professionalName: proName(db, patient.professionalId),
    next: upcoming[0] || null,
    upcoming,
    receipts,
    balance: balanceOf(db.movements, patient.id).balance,
  }
}

export function staffSummary(db, u, nowMs) {
  const day0 = startOfDay(nowMs)
  const day1 = day0 + 24 * 60 * MIN
  const visible = new Set(listPatients(db, u, nowMs).map((p) => p.id))
  const today = db.appointments.filter((a) => visible.has(a.patientId) && toMs(a.start) >= day0 && toMs(a.start) < day1 && ['Reservado', 'Confirmado', 'Atendido', 'Ausente'].includes(a.status))
  const reqs = listRequests(db, u, nowMs)
  return {
    patients: visible.size,
    todayAppointments: today.sort((a, b) => toMs(a.start) - toMs(b.start)).map((a) => apptView(db, u, a, nowMs)),
    openRequests: reqs.filter((r) => ['Nueva', 'Vencida'].includes(r.displayStatus)).length,
    overdueRequests: reqs.filter((r) => r.displayStatus === 'Vencida').length,
  }
}

/* ───────────── Ficha clínica ───────────── */

const userName = (db, id) => db.users.find((x) => x.id === id)?.name || '—'

/** Mediciones vigentes en orden cronológico, cada una con la diferencia contra la anterior. */
export function measurementSeries(db, patientId) {
  const vig = db.measurements.filter((m) => m.patientId === patientId && m.status === 'vigente').sort((a, b) => toMs(a.takenAt) - toMs(b.takenAt))
  return vig.map((m, i) => ({ ...m, diff: diffMeasurements(m, vig[i - 1]), previousId: vig[i - 1]?.id || null, authorName: userName(db, m.authorId) }))
}

/**
 * Ficha completa. Devuelve null si el rol no tiene acceso clínico (recepción nunca).
 * La lectura de la ficha se registra aparte con el comando chart.open.
 */
export function chartView(db, u, patientId, nowMs) {
  const patient = db.patients.find((p) => p.id === patientId)
  const access = clinicalAccess(db, u, patient, nowMs)
  if (!access || access.level === 'portal') return null
  const appts = db.appointments.filter((a) => a.patientId === patientId).sort((a, b) => toMs(b.start) - toMs(a.start))
  const plans = db.plans.filter((p) => p.patientId === patientId).sort((a, b) => b.version - a.version).map((p) => ({ ...p, authorName: userName(db, p.authorId) }))
  const history = db.history.filter((h) => h.patientId === patientId).sort((a, b) => b.version - a.version).map((h) => ({ ...h, authorName: userName(db, h.authorId) }))
  const allMeasurements = db.measurements.filter((m) => m.patientId === patientId).sort((a, b) => toMs(b.takenAt) - toMs(a.takenAt) || b.version - a.version).map((m) => ({ ...m, authorName: userName(db, m.authorId) }))
  const followups = db.followups.filter((f) => f.patientId === patientId).sort((a, b) => toMs(b.date) - toMs(a.date)).map((f) => ({ ...f, authorName: userName(db, f.authorId) }))
  const timeline = [
    ...appts.filter((a) => a.status !== 'Reprogramado').map((a) => ({ at: a.start, type: 'turno', title: serviceById(db, a.serviceId)?.name, detail: `${proName(db, a.professionalId)} · ${a.status}`, status: a.status })),
    ...allMeasurements.map((m) => ({ at: m.takenAt, type: 'medicion', title: `Medición (${m.protocol}) v${m.version}`, detail: m.status === 'corregida' ? 'Corregida' : m.correctionReason ? `Corrección: ${m.correctionReason}` : `${m.values.weightKg} kg`, status: m.status })),
    ...plans.filter((p) => p.publishedAt).map((p) => ({ at: p.publishedAt, type: 'plan', title: `Plan versión ${p.version} publicado`, detail: p.title, status: p.status })),
    ...history.map((h) => ({ at: h.createdAt, type: 'historia', title: `Historia clínica versión ${h.version}`, detail: h.authorName, status: h.status })),
    ...followups.map((f) => ({ at: f.date, type: 'seguimiento', title: { videollamada: 'Videollamada', plan_enviado: 'Plan enviado por descarga', nota: 'Nota de seguimiento remoto' }[f.kind], detail: f.text || f.link, status: null })),
  ].sort((a, b) => toMs(b.at) - toMs(a.at))
  return {
    access,
    patient: { ...patient, professionalName: proName(db, patient.professionalId) },
    canWrite: access.level === 'total',
    canAssign: u.role === 'direccion',
    history,
    notes: db.notes.filter((n) => n.patientId === patientId).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)).map((n) => ({ ...n, authorName: userName(db, n.authorId) })),
    series: measurementSeries(db, patientId),
    allMeasurements,
    plans,
    currentPlan: plans.find((p) => CURRENT_PLAN_STATES.includes(p.status)) || null,
    draft: plans.find((p) => p.status === 'Borrador') || null,
    appointments: appts.map((a) => ({ ...a, serviceName: serviceById(db, a.serviceId)?.name })),
    shares: db.shares.filter((s) => s.patientId === patientId).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))
      .map((s) => ({ ...s, toName: proName(db, s.toProfessionalId), active: !s.revokedAt && toMs(s.expiresAt) > nowMs })),
    followups,
    timeline,
    followUpPending: needsFollowUp(patient, db.measurements, nowMs),
    professionals: db.professionals.map(({ id, name, certifications }) => ({ id, name, certifications })),
    myCertified: !!db.professionals.find((p) => p.userId === u.id)?.certifications?.includes('antropometria'),
  }
}

/** Lo clínico que ve el paciente: solo lo publicado para él. Nunca notas internas ni versiones corregidas. */
export function portalClinical(db, u) {
  const patient = db.patients.find((p) => p.userId === u?.id)
  if (!patient) return null
  const plan = db.plans.find((p) => p.patientId === patient.id && CURRENT_PLAN_STATES.includes(p.status)) || null
  const series = measurementSeries(db, patient.id).map(({ id, takenAt, protocol, values, derived, diff, version, correctionReason, units }) => ({ id, takenAt, protocol, values, derived, diff, version, corrected: !!correctionReason, units }))
  return {
    plan: plan && { id: plan.id, version: plan.version, status: plan.status, title: plan.title, season: plan.season, kcal: plan.kcal, proteinGkg: plan.proteinGkg, choGkg: plan.choGkg, meals: plan.meals, sections: plan.sections, patientMessage: plan.patientMessage, publishedAt: plan.publishedAt, professionalName: proName(db, patient.professionalId) },
    series,
    followups: db.followups.filter((f) => f.patientId === patient.id).sort((a, b) => toMs(b.date) - toMs(a.date)).map(({ id, kind, date, text, link }) => ({ id, kind, date, text, link })),
    patientName: patient.name,
  }
}

/** Registro de accesos a fichas: solo dirección. */
export function accessLogView(db, u) {
  if (u?.role !== 'direccion') return null
  return {
    entries: db.accessLog.slice().sort((a, b) => toMs(b.at) - toMs(a.at)).map((l) => ({
      ...l, userName: userName(db, l.userId), role: db.users.find((x) => x.id === l.userId)?.role, patientName: db.patients.find((p) => p.id === l.patientId)?.name,
    })),
    shares: db.shares.slice().sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)).map((s) => ({
      ...s, patientName: db.patients.find((p) => p.id === s.patientId)?.name, toName: proName(db, s.toProfessionalId), fromName: proName(db, s.fromProfessionalId),
    })),
  }
}

/* ───────────── Catálogo ───────────── */

export function catalogView(db, nowMs) {
  return {
    services: db.services.map((s) => ({
      ...s,
      currentPrice: priceAt(db.prices, s.id, nowMs),
      prices: db.prices.filter((p) => p.serviceId === s.id).sort((a, b) => toMs(b.validFrom) - toMs(a.validFrom)),
      futureAppointments: db.appointments.filter((a) => a.serviceId === s.id && ['Reservado', 'Confirmado'].includes(a.status) && toMs(a.start) > nowMs).length,
    })),
    rooms: db.rooms,
  }
}
