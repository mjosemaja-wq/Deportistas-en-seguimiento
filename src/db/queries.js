// Lecturas filtradas por rol. La UI solo usa estas funciones (equivalente a consultas con RLS).
import { toMs, startOfDay, MIN } from '../engine/clock.js'
import { requestStatus, msUntilDue, priceAt, daySlots, findConflicts, firstFreeRoom, isWithinBusinessHours, balanceOf } from '../engine/rules.js'
import { canManageRequests, canReadPatientAdmin, professionalIdOf } from './policies.js'

/** Vista pública de prestaciones: solo nombre, duración, modalidad y precio vigente. */
export function publicServices(db, nowMs) {
  return db.services.map((s) => ({ name: s.name, duration: s.duration, modality: s.modality, price: priceAt(db.prices, s.id, nowMs)?.amount ?? null }))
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
        nextAppointment: next ? { ...next, serviceName: db.services.find((s) => s.id === next.serviceId)?.name } : null,
        balance: u.role === 'paciente' || u.role === 'profesional' ? null : balanceOf(db.movements, p.id).balance,
        viaShare,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export function serviceById(db, id) { return db.services.find((s) => s.id === id) }

/** Horarios libres de un día para una prestación y un profesional (para el formulario de reserva). */
export function freeSlots(db, { serviceId, professionalId, dayMs, nowMs }) {
  const s = serviceById(db, serviceId)
  if (!s || !professionalId) return []
  return daySlots(startOfDay(dayMs), s.duration).filter((start) => {
    if (start <= nowMs) return false
    const end = start + s.duration * MIN
    if (!isWithinBusinessHours(start, s.duration)) return false
    const roomId = s.modality === 'presencial' ? firstFreeRoom(db.rooms, db.appointments, start, end)?.id : null
    if (s.modality === 'presencial' && !roomId) return false
    const c = findConflicts(db.appointments, { professionalId, roomId, start, end })
    return !c.professional && !c.room
  })
}

/** Datos del portal del paciente logueado. */
export function portalSummary(db, u, nowMs) {
  const patient = db.patients.find((p) => p.userId === u?.id)
  if (!patient) return null
  const appts = db.appointments.filter((a) => a.patientId === patient.id)
  const next = appts.filter((a) => ['Reservado', 'Confirmado'].includes(a.status) && toMs(a.start) > nowMs).sort((a, b) => toMs(a.start) - toMs(b.start))[0] || null
  return {
    patient: { name: patient.name, sport: patient.sport, objective: patient.objective, season: patient.season },
    professionalName: proName(db, patient.professionalId),
    next: next ? { ...next, serviceName: serviceById(db, next.serviceId)?.name, roomName: db.rooms.find((r) => r.id === next.roomId)?.name || null, prep: serviceById(db, next.serviceId)?.prep } : null,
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
    todayAppointments: today.sort((a, b) => toMs(a.start) - toMs(b.start)).map((a) => ({
      ...a,
      patientName: db.patients.find((p) => p.id === a.patientId)?.name,
      serviceName: serviceById(db, a.serviceId)?.name,
      professionalName: proName(db, a.professionalId),
      roomName: db.rooms.find((r) => r.id === a.roomId)?.name || 'Online',
    })),
    openRequests: reqs.filter((r) => ['Nueva', 'Vencida'].includes(r.displayStatus)).length,
    overdueRequests: reqs.filter((r) => r.displayStatus === 'Vencida').length,
  }
}
