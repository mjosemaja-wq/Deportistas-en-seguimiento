// Operaciones de negocio. Cada handler corre dentro de una transacción (ver commands.js):
// valida el estado actual, escribe y emite eventos. Si lanza, no queda nada escrito.
import { DomainError } from './store.js'
import { hashPassword } from './seed.js'
import { newId } from '../engine/hash.js'
import { MIN, toMs, iso } from '../engine/clock.js'
import { canTransition, REQUEST_TRANSITIONS, SEASONS } from '../engine/catalog.js'
import { validateBooking, firstFreeRoom, priceAt, depositRequired, requestStatus } from '../engine/rules.js'
import { canManageRequests, professionalIdOf } from './policies.js'

const STAFF_FRONT = ['recepcion', 'direccion']

const clean = (s, max = 300) => (typeof s === 'string' ? s.trim().slice(0, max) : '')
const PHONE_RE = /^[+\d][\d\s-]{7,20}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function invalid(fields) {
  const first = Object.values(fields)[0]
  throw new DomainError('VALIDATION', first, { fields })
}

function find(list, id, what) {
  const row = list.find((r) => r.id === id)
  if (!row) throw new DomainError('NOT_FOUND', `No encontramos ${what}. Actualizá la pantalla.`)
  return row
}

const snapshot = (row, keys) => (row ? Object.fromEntries(keys.map((k) => [k, row[k]])) : null)

/** Reserva compartida por "agendar" y "convertir solicitud". Valida todo en la base. */
export function bookAppointment(db, ctx, input) {
  const patient = db.patients.find((p) => p.id === input.patientId)
  const service = db.services.find((s) => s.id === input.serviceId)
  const professional = db.professionals.find((p) => p.id === input.professionalId)
  const startMs = toMs(input.start)
  if (!Number.isFinite(startMs)) invalid({ start: 'Elegí día y horario.' })
  const endMs = service ? startMs + service.duration * MIN : startMs
  let roomId = null
  if (service?.modality === 'presencial') {
    if (input.roomId) {
      roomId = find(db.rooms, input.roomId, 'el consultorio').id
    } else {
      roomId = firstFreeRoom(db.rooms, db.appointments, startMs, endMs)?.id || null
    }
  }
  const fails = validateBooking({ patient, service, professional, roomId, startMs, nowMs: ctx.now, appointments: db.appointments, services: db.services })
  if (fails.length) throw new DomainError(fails[0].code, fails[0].message, { fails })
  const price = priceAt(db.prices, service.id, ctx.now) // el precio se congela al agendar
  if (!price) throw new DomainError('NO_PRICE', 'Esta prestación no tiene precio vigente. Pedile a dirección que lo cargue.')
  const appt = {
    id: newId('tur'), patientId: patient.id, serviceId: service.id, professionalId: professional.id, roomId, modality: service.modality,
    start: iso(startMs), end: iso(endMs), status: 'Reservado', price: price.amount, priceId: price.id, bookedAt: ctx.nowIso, bookedBy: ctx.actor?.id ?? null,
    videoLink: service.modality === 'online' ? clean(input.videoLink, 200) || null : null,
    requiresDeposit: depositRequired(db.appointments, patient.id), depositMovementId: null, cancelledAt: null, cancelReason: null, rev: 1,
  }
  db.appointments.push(appt)
  ctx.emit('appointment', appt.id, null, snapshot(appt, ['status', 'start', 'professionalId', 'roomId', 'price', 'rev']), `Turno reservado: ${service.name}`)
  return appt
}

function validatePatientInput(p, db) {
  const fields = {}
  if (clean(p.name, 80).length < 3) fields.name = 'Escribí nombre y apellido.'
  if (!PHONE_RE.test(clean(p.phone, 30))) fields.phone = 'Revisá el celular: solo números, espacios o guiones.'
  if (!clean(p.sport, 60)) fields.sport = 'Contanos qué deporte o actividad hace.'
  if (!clean(p.objective, 200)) fields.objective = 'Escribí el objetivo de la consulta.'
  if (p.season && !SEASONS[p.season]) fields.season = 'Elegí un período de temporada válido.'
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
      if (d.phone && !PHONE_RE.test(clean(d.phone, 30))) fields.phone = 'Revisá el celular.'
      if (Object.keys(fields).length) invalid(fields)
      if (db.users.some((u) => u.email === email)) throw new DomainError('EMAIL_TAKEN', 'Ya hay una cuenta con ese correo. Ingresá con tu contraseña.', { fields: { email: 'Ya registrado.' } })
      const user = { id: newId('u'), email, role: 'paciente', name: clean(d.name, 80), passwordHash: hashPassword(d.password), createdAt: ctx.nowIso }
      db.users.push(user)
      const patient = {
        id: newId('pac'), userId: user.id, name: user.name, phone: clean(d.phone, 30) || null, email, birthYear: null, sport: clean(d.sport, 60) || null,
        objective: null, season: null, onlineOnly: false, city: null, professionalId: null, status: 'activo', createdAt: ctx.nowIso, rev: 1,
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
      if (clean(d.name, 80).length < 3) fields.name = 'Escribí tu nombre y apellido.'
      if (!PHONE_RE.test(clean(d.phone, 30))) fields.phone = 'Dejanos un celular válido para responderte.'
      if (d.email && !EMAIL_RE.test(clean(d.email, 120))) fields.email = 'Revisá el correo o dejalo vacío.'
      if (!clean(d.sport, 60)) fields.sport = 'Contanos qué deporte hacés.'
      if (clean(d.message, 600).length < 5) fields.message = 'Contanos en pocas palabras qué buscás.'
      if (!['presencial', 'online'].includes(d.modality)) fields.modality = 'Elegí presencial u online.'
      if (!d.consent) fields.consent = 'Necesitamos tu conformidad para usar estos datos y responderte.'
      if (Object.keys(fields).length) invalid(fields)
      const req = {
        id: newId('sol'), name: clean(d.name, 80), phone: clean(d.phone, 30), email: clean(d.email, 120) || null, sport: clean(d.sport, 60),
        objective: clean(d.message, 600), modality: d.modality, message: clean(d.message, 600), createdAt: ctx.nowIso, status: 'Nueva',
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
        id: newId('pac'), userId: null, name: clean(p.name, 80), phone: clean(p.phone, 30), email: req.email, birthYear: null,
        sport: clean(p.sport, 60), objective: clean(p.objective, 200), season: p.season || null, onlineOnly: !!p.onlineOnly, city: clean(p.city, 60) || null,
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

  /* Reserva de turno para un paciente existente. */
  'appointment.book': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'appointment',
    run(db, ctx) {
      const d = ctx.data
      if (ctx.actor.role === 'profesional') {
        const patient = db.patients.find((p) => p.id === d.patientId)
        if (!patient || patient.professionalId !== professionalIdOf(db, ctx.actor))
          throw new DomainError('FORBIDDEN', 'Solo podés agendar turnos de tus pacientes asignados.')
      }
      const appt = bookAppointment(db, ctx, d)
      ctx.fault('after-appointment')
      return { entityId: appt.id, rev: appt.rev, requiresDeposit: appt.requiresDeposit }
    },
  },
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
