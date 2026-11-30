// Políticas de acceso por rol: el equivalente a RLS. Toda lectura de la UI pasa por
// src/db/queries.js, que filtra con estas funciones; la UI nunca lee el estado crudo.
import { toMs } from '../engine/clock.js'

export const isStaff = (u) => ['direccion', 'profesional', 'recepcion'].includes(u?.role)
export const professionalIdOf = (db, u) => db.professionals.find((p) => p.userId === u?.id)?.id || null

export function activeShare(db, u, patientId, nowMs) {
  const proId = professionalIdOf(db, u)
  if (!proId) return null
  return db.shares.find((s) => s.patientId === patientId && s.toProfessionalId === proId && !s.revokedAt && toMs(s.expiresAt) > nowMs) || null
}

/** Datos administrativos (nombre, contacto, agenda, cobros). */
export function canReadPatientAdmin(db, u, patient, nowMs) {
  if (!u || !patient) return false
  if (u.role === 'direccion' || u.role === 'recepcion') return true
  if (u.role === 'paciente') return patient.userId === u.id
  if (u.role === 'profesional') return patient.professionalId === professionalIdOf(db, u) || !!activeShare(db, u, patient.id, nowMs)
  return false
}

/** Historia clínica, mediciones, planes y notas. Recepción nunca. */
export function clinicalAccess(db, u, patient, nowMs) {
  if (!u || !patient) return null
  if (u.role === 'direccion') {
    const share = activeShare(db, u, patient.id, nowMs)
    return { level: 'total', via: share ? 'interconsulta' : 'direccion', share }
  }
  if (u.role === 'profesional') {
    if (patient.professionalId === professionalIdOf(db, u)) return { level: 'total', via: 'asignado', share: null }
    const share = activeShare(db, u, patient.id, nowMs)
    return share ? { level: 'lectura', via: 'interconsulta', share } : null
  }
  if (u.role === 'paciente' && patient.userId === u.id) return { level: 'portal', via: 'propio', share: null }
  return null
}

export const canManageRequests = (u) => u?.role === 'recepcion' || u?.role === 'direccion'
export const canSeeAuditLog = (u) => u?.role === 'direccion'
