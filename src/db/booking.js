// Utilidades compartidas por las operaciones (handlers). Todo corre dentro de la transacción.
import { DomainError } from './store.js'
import { newId } from '../engine/hash.js'
import { MIN, toMs, iso } from '../engine/clock.js'
import { validateBooking, firstFreeRoom, priceAt, depositRequired, blocksAsBusy, nextReceiptNo } from '../engine/rules.js'

export const clean = (s, max = 300) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

export function invalid(fields) {
  const first = Object.values(fields)[0]
  throw new DomainError('VALIDATION', first, { fields })
}

export function find(list, id, what) {
  const row = list.find((r) => r.id === id)
  if (!row) throw new DomainError('NOT_FOUND', `No encontramos ${what}. Actualizá la pantalla.`)
  return row
}

export const snapshot = (row, keys) => (row ? Object.fromEntries(keys.map((k) => [k, row[k]])) : null)
export const APPT_KEYS = ['status', 'start', 'professionalId', 'roomId', 'price', 'requiresDeposit', 'depositMovementId', 'rev']

/** Turnos + bloqueos vigentes: todo lo que ocupa agenda. */
export const busyList = (db) => [...db.appointments, ...blocksAsBusy(db.blocks)]

/**
 * Reserva un bloque de agenda. Valida en la base: primera vez, certificación, modalidad,
 * horario del consultorio, superposición de profesional y consultorio, y bloqueos.
 * options.keepPrice: precio congelado de un turno anterior (reprogramación).
 */
export function bookAppointment(db, ctx, input, options = {}) {
  const patient = db.patients.find((p) => p.id === input.patientId)
  const service = db.services.find((s) => s.id === input.serviceId)
  const professional = db.professionals.find((p) => p.id === input.professionalId)
  const startMs = toMs(input.start)
  if (!Number.isFinite(startMs)) invalid({ start: 'Elegí día y horario.' })
  const endMs = service ? startMs + service.duration * MIN : startMs
  const busy = busyList(db)
  let roomId = null
  if (service?.modality === 'presencial') {
    roomId = input.roomId
      ? find(db.rooms, input.roomId, 'el consultorio').id
      : firstFreeRoom(db.rooms, busy.filter((a) => a.id !== options.rescheduleOf), startMs, endMs)?.id || null
  }
  const fails = validateBooking({
    patient, service, professional, roomId, startMs, nowMs: ctx.now, appointments: db.appointments, busy, services: db.services, rooms: db.rooms,
    rescheduleOf: options.rescheduleOf,
  })
  if (fails.length) throw new DomainError(fails[0].code, fails[0].message, { fails })
  let price = options.keepPrice
  if (!price) {
    const p = priceAt(db.prices, service.id, ctx.now) // el precio se congela al agendar
    if (!p) throw new DomainError('NO_PRICE', 'Esta prestación no tiene precio vigente. Pedile a dirección que lo cargue.')
    price = { amount: p.amount, id: p.id }
  }
  const appt = {
    id: newId('tur'), patientId: patient.id, serviceId: service.id, professionalId: professional.id, roomId, modality: service.modality,
    start: iso(startMs), end: iso(endMs), status: 'Reservado', price: price.amount, priceId: price.id, bookedAt: ctx.nowIso, bookedBy: ctx.actor?.id ?? null,
    videoLink: service.modality === 'online' ? clean(input.videoLink, 200) || null : null,
    requiresDeposit: options.requiresDeposit ?? depositRequired(db.appointments, patient.id),
    depositMovementId: options.depositMovementId ?? null, cancelledAt: null, cancelReason: null,
    rescheduledFrom: options.rescheduleOf ?? null, rescheduledTo: null, attendedAt: null, rev: 1,
  }
  db.appointments.push(appt)
  ctx.emit('appointment', appt.id, null, snapshot(appt, APPT_KEYS), options.rescheduleOf ? `Turno reprogramado desde ${options.rescheduleOf}` : `Turno reservado: ${service.name}`)
  return appt
}

/** Agrega un movimiento (cargo, cobro o anulación). Los cobros reciben el próximo recibo correlativo. */
export function addMovement(db, ctx, m) {
  const mv = {
    id: newId('mov'), voided: false, voidedAt: null, voidReason: null, voidedBy: null, at: ctx.nowIso, actorId: ctx.actor?.id ?? null, ...m,
  }
  if (mv.kind === 'cobro') mv.receiptNo = nextReceiptNo(db.movements)
  db.movements.push(mv)
  ctx.emit('movement', mv.id, null, snapshot(mv, ['kind', 'amount', 'receiptNo', 'appointmentId']), `${mv.kind === 'cobro' ? `Cobro, recibo ${mv.receiptNo}` : mv.kind === 'cargo' ? 'Cargo' : 'Anulación'}: ${mv.concept}`)
  return mv
}
