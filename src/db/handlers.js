// Operaciones de negocio. Cada handler corre dentro de una transacción (ver commands.js):
// valida el estado actual, escribe y emite eventos. Si lanza, no queda nada escrito.
import { DomainError } from './store.js'
import { hashPassword } from './seed.js'
import { newId } from '../engine/hash.js'
import { canTransition, REQUEST_TRANSITIONS, SEASONS, SERVICE_LINES, TIME_SLOTS, LEVELS } from '../engine/catalog.js'
import { normalizePhone } from '../engine/phone.js'
import { requestStatus } from '../engine/rules.js'
import { canManageRequests, professionalIdOf } from './policies.js'
import { clean, invalid, find, snapshot, bookAppointment } from './booking.js'
import { agendaHandlers } from './handlers.agenda.js'
import { billingHandlers } from './handlers.billing.js'
import { catalogHandlers } from './handlers.catalog.js'
import { clinicalHandlers } from './handlers.clinical.js'
import { adminHandlers } from './handlers.admin.js'

export { bookAppointment }

const STAFF_FRONT = ['recepcion', 'direccion']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isFullName = (s) => clean(s, 80).split(/\s+/).filter((w) => w.length >= 2).length >= 2

function validatePatientInput(p, db) {
  const fields = {}
  if (!isFullName(p.name)) fields.name = 'Escribí nombre y apellido.'
  if (!normalizePhone(p.phone)) fields.phone = 'El celular tiene que tener 10 dígitos: código de área sin 0 y número sin 15.'
  if (!clean(p.sport, 60)) fields.sport = 'Contanos qué deporte o actividad hace.'
  if (!clean(p.objective, 200)) fields.objective = 'Escribí el objetivo de la consulta.'
  if (p.season && !SEASONS[p.season]) fields.season = 'Elegí un período de temporada válido.'
  if (p.level && !LEVELS[p.level]) fields.level = 'Elegí un nivel válido.'
  if (!db.professionals.some((x) => x.id === p.professionalId)) fields.professionalId = 'Asigná un profesional.'
  if (Object.keys(fields).length) invalid(fields)
}

export const handlers = {
  /* Registro público: crea SIEMPRE un usuario paciente. Cualquier "role" del formulario se ignora. */
  'auth.register': {
    roles: 'public', entity: 'user',
    run(db, ctx) {
      const d = ctx.data
      const email = clean(d.email, 120).toLowerCase()
      const fields = {}
      if (clean(d.name, 80).length < 3) fields.name = 'Escribí tu nombre y apellido.'
      if (!EMAIL_RE.test(email)) fields.email = 'Revisá el correo.'
      if (typeof d.password !== 'string' || d.password.length < 8) fields.password = 'La contraseña necesita al menos 8 caracteres.'
      if (d.phone && !normalizePhone(d.phone)) fields.phone = 'El celular tiene que tener 10 dígitos.'
      if (Object.keys(fields).length) invalid(fields)
      if (db.users.some((u) => u.email === email)) throw new DomainError('EMAIL_TAKEN', 'Ya hay una cuenta con ese correo. Ingresá con tu contraseña.', { fields: { email: 'Ya registrado.' } })
      const user = { id: newId('u'), email, role: 'paciente', name: clean(d.name, 80), passwordHash: hashPassword(d.password), createdAt: ctx.nowIso }
      db.users.push(user)
      const patient = {
        id: newId('pac'), userId: user.id, name: user.name, phone: normalizePhone(d.phone), email, birthYear: null, sport: clean(d.sport, 60) || null,
        objective: null, season: null, level: null, onlineOnly: false, city: null, professionalId: null, status: 'activo', createdAt: ctx.nowIso, rev: 1,
      }
      db.patients.push(patient)
      ctx.emit('user', user.id, null, { role: 'paciente' }, 'Registro público de paciente')
      return { entityId: user.id, userId: user.id, patientId: patient.id }
    },
  },

  /* Solicitud pública desde el sitio. */
  'request.create': {
    roles: 'public', entity: 'request',
    run(db, ctx) {
      const d = ctx.data
      const fields = {}
      // Paso 1: prestación y modalidad
      if (!SERVICE_LINES[d.serviceLine]) fields.serviceLine = 'Elegí una prestación.'
      if (!['presencial', 'online'].includes(d.modality)) fields.modality = 'Elegí presencial u online.'
      else if (d.serviceLine === 'online' && d.modality !== 'online') fields.modality = 'La consulta online es por videollamada.'
      else if (d.serviceLine === 'antropometria' && d.modality !== 'presencial') fields.modality = 'La antropometría es solo presencial.'
      // Paso 2: franja horaria
      if (!TIME_SLOTS[d.timeSlot]) fields.timeSlot = 'Elegí una franja horaria.'
      // Paso 3: datos
      if (!isFullName(d.name)) fields.name = 'Escribí tu nombre y apellido.'
      if (!normalizePhone(d.phone)) fields.phone = 'El celular tiene que tener 10 dígitos: código de área sin 0 y número sin 15. Ej.: 11 5555 1234.'
      if (d.email && !EMAIL_RE.test(clean(d.email, 120))) fields.email = 'Revisá el correo o dejalo vacío.'
      if (!clean(d.sport, 60)) fields.sport = 'Contanos qué deporte hacés.'
      if (!d.consent) fields.consent = 'Necesitamos tu conformidad para usar estos datos y responderte.'
      if (Object.keys(fields).length) invalid(fields)
      const message = clean(d.message, 600) || `Consulta por ${SERVICE_LINES[d.serviceLine].toLowerCase()}`
      const req = {
        id: newId('sol'), name: clean(d.name, 80), phone: normalizePhone(d.phone), email: clean(d.email, 120) || null, sport: clean(d.sport, 60),
        serviceLine: d.serviceLine, timeSlot: d.timeSlot,
        objective: message, modality: d.modality, message, createdAt: ctx.nowIso, status: 'Nueva',
        respondedAt: null, respondedBy: null, patientId: null, discardReason: null, contactNote: null, rev: 1,
      }
      db.requests.push(req)
      ctx.emit('request', req.id, null, { status: 'Nueva', rev: 1 }, 'Solicitud recibida desde el sitio')
      return { entityId: req.id }
    },
  },

  'request.contact': {
    roles: STAFF_FRONT, entity: 'request',
    run(db, ctx) {
      const req = find(db.requests, ctx.cmd.entityId, 'la solicitud')
      ctx.expectRev(req, 'solicitud')
      transitionRequest(req, 'Contactada', ctx)
      req.contactNote = clean(ctx.data.note, 300) || null
      return { entityId: req.id, rev: req.rev }
    },
  },

  'request.discard': {
    roles: STAFF_FRONT, entity: 'request',
    run(db, ctx) {
      const req = find(db.requests, ctx.cmd.entityId, 'la solicitud')
      ctx.expectRev(req, 'solicitud')
      const reason = clean(ctx.data.reason, 300)
      if (reason.length < 3) invalid({ reason: 'Escribí el motivo para descartarla.' })
      transitionRequest(req, 'Descartada', ctx, reason)
      req.discardReason = reason
      return { entityId: req.id, rev: req.rev }
    },
  },

  /* Convierte la solicitud en paciente y, si se indica, le reserva la primera consulta. Todo o nada. */
  'request.convert': {
    roles: STAFF_FRONT, entity: 'request',
    run(db, ctx) {
      const req = find(db.requests, ctx.cmd.entityId, 'la solicitud')
      ctx.expectRev(req, 'solicitud')
      if (req.patientId) throw new DomainError('ALREADY_CONVERTED', 'Esta solicitud ya se convirtió en paciente.')
      const p = ctx.data.patient || {}
      validatePatientInput(p, db)
      const patient = {
        id: newId('pac'), userId: null, name: clean(p.name, 80), phone: normalizePhone(p.phone), email: req.email, birthYear: null,
        sport: clean(p.sport, 60), objective: clean(p.objective, 200), season: p.season || null, level: p.level || null, onlineOnly: !!p.onlineOnly, city: clean(p.city, 60) || null,
        professionalId: p.professionalId, status: 'activo', createdAt: ctx.nowIso, rev: 1,
      }
      db.patients.push(patient)
      ctx.emit('patient', patient.id, null, snapshot(patient, ['name', 'professionalId', 'season', 'rev']), `Alta del paciente desde la solicitud ${req.id}`)
      ctx.fault('after-patient')
      let appt = null
      if (ctx.data.appointment) {
        appt = bookAppointment(db, ctx, { ...ctx.data.appointment, patientId: patient.id, professionalId: patient.professionalId })
        ctx.fault('after-appointment')
      }
      req.patientId = patient.id
      transitionRequest(req, appt ? 'Agendada' : 'Contactada', ctx)
      return { entityId: req.id, rev: req.rev, patientId: patient.id, appointmentId: appt?.id ?? null }
    },
  },

  ...agendaHandlers,
  ...billingHandlers,
  ...catalogHandlers,
  ...clinicalHandlers,
  ...adminHandlers,
}

function transitionRequest(req, to, ctx, reason = null) {
  if (!canManageRequests(ctx.actor)) throw new DomainError('FORBIDDEN', 'Tu rol no gestiona solicitudes.')
  if (!canTransition(REQUEST_TRANSITIONS, req.status, to))
    throw new DomainError('INVALID_TRANSITION', `La solicitud está «${requestStatus(req, ctx.now)}» y no puede pasar a «${to}». Actualizá la pantalla.`)
  const before = snapshot(req, ['status', 'respondedAt', 'rev'])
  if (!req.respondedAt) { req.respondedAt = ctx.nowIso; req.respondedBy = ctx.actor.id }
  req.status = to
  req.rev += 1
  ctx.emit('request', req.id, before, snapshot(req, ['status', 'respondedAt', 'rev']), `Solicitud ${to.toLowerCase()}`, reason)
}
