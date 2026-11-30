// Operaciones de agenda: reservar, confirmar, seña, atender, ausente, cancelar, reprogramar y bloqueos.
// Cada una valida el estado vigente y la revisión esperada dentro de la transacción.
import { DomainError } from './store.js'
import { newId } from '../engine/hash.js'
import { toMs, iso, formatDate, formatTime } from '../engine/clock.js'
import { canTransition, APPOINTMENT_TRANSITIONS, CONFIG } from '../engine/catalog.js'
import { cancellationFee, noShowFee, depositAmount, depositRequired, overlaps, occupies, isBlockAligned } from '../engine/rules.js'
import { professionalIdOf } from './policies.js'
import { clean, invalid, find, snapshot, APPT_KEYS, bookAppointment, addMovement } from './booking.js'

const FRONT = ['recepcion', 'direccion']
const METHODS = ['Efectivo', 'Transferencia', 'Débito', 'Crédito']

function loadAppt(db, ctx) {
  const appt = find(db.appointments, ctx.cmd.entityId, 'el turno')
  ctx.expectRev(appt, 'turno')
  return appt
}

/** Un profesional solo opera sobre sus propios turnos. */
function assertOwnPro(db, ctx, appt) {
  if (ctx.actor.role === 'profesional' && appt.professionalId !== professionalIdOf(db, ctx.actor))
    throw new DomainError('FORBIDDEN', 'Solo podés operar sobre tus propios turnos.')
}

function transition(appt, to, ctx, effect, reason = null) {
  if (!canTransition(APPOINTMENT_TRANSITIONS, appt.status, to))
    throw new DomainError('INVALID_TRANSITION', `El turno está «${appt.status}» y no puede pasar a «${to}». Actualizá los datos.`)
  const before = snapshot(appt, APPT_KEYS)
  appt.status = to
  appt.rev += 1
  ctx.emit('appointment', appt.id, before, snapshot(appt, APPT_KEYS), effect, reason)
}

const svcName = (db, appt) => db.services.find((s) => s.id === appt.serviceId)?.name || 'Prestación'

/** Marca la seña como requerida en los próximos turnos reservados del paciente. */
function flagNextForDeposit(db, ctx, patientId) {
  if (!depositRequired(db.appointments, patientId)) return
  for (const a of db.appointments) {
    if (a.patientId === patientId && a.status === 'Reservado' && toMs(a.start) > ctx.now && !a.requiresDeposit) {
      const before = snapshot(a, APPT_KEYS)
      a.requiresDeposit = true
      a.rev += 1
      ctx.emit('appointment', a.id, before, snapshot(a, APPT_KEYS), 'Exige seña: dos ausencias seguidas')
    }
  }
}

export const agendaHandlers = {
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

  /* Confirmar: si el paciente tiene dos ausencias seguidas, exige la seña registrada antes. */
  'appointment.confirm': {
    roles: FRONT, entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      if (toMs(appt.start) <= ctx.now) throw new DomainError('PAST_APPOINTMENT', 'El turno ya empezó: registralo como atendido o ausente.')
      if (appt.requiresDeposit && !appt.depositMovementId)
        throw new DomainError('DEPOSIT_REQUIRED', `Para confirmar falta registrar la seña de ${depositAmount(appt).toLocaleString('es-AR')} pesos (${CONFIG.depositPct} %): el paciente tiene dos ausencias seguidas.`)
      transition(appt, 'Confirmado', ctx, 'Turno confirmado')
      return { entityId: appt.id, rev: appt.rev }
    },
  },

  /* Seña del 50 %: es un cobro con recibo vinculado al turno. */
  'appointment.deposit': {
    roles: FRONT, entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      if (!['Reservado', 'Confirmado'].includes(appt.status)) throw new DomainError('INVALID_TRANSITION', 'Solo se registra seña en turnos reservados.')
      if (appt.depositMovementId) throw new DomainError('DEPOSIT_EXISTS', 'Este turno ya tiene la seña registrada.')
      const method = ctx.data.method
      if (!METHODS.includes(method)) invalid({ method: 'Elegí el medio de pago.' })
      const mv = addMovement(db, ctx, {
        kind: 'cobro', patientId: appt.patientId, appointmentId: appt.id, concept: `Seña 50 %: ${svcName(db, appt)} del ${formatDate(appt.start)} ${formatTime(appt.start)}`,
        amount: depositAmount(appt), method, professionalId: appt.professionalId, serviceId: appt.serviceId, serviceDate: appt.start, isDeposit: true,
      })
      ctx.fault('after-deposit-movement')
      const before = snapshot(appt, APPT_KEYS)
      appt.depositMovementId = mv.id
      appt.rev += 1
      ctx.emit('appointment', appt.id, before, snapshot(appt, APPT_KEYS), `Seña registrada con recibo ${mv.receiptNo}`)
      return { entityId: appt.id, rev: appt.rev, movementId: mv.id, receiptNo: mv.receiptNo }
    },
  },

  /* Atendido: genera el cargo de la prestación al precio congelado. */
  'appointment.attend': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      assertOwnPro(db, ctx, appt)
      if (toMs(appt.start) > ctx.now) throw new DomainError('FUTURE_APPOINTMENT', 'El turno todavía no empezó. Marcalo atendido cuando ocurra.')
      transition(appt, 'Atendido', ctx, 'Paciente atendido')
      appt.attendedAt = ctx.nowIso
      addMovement(db, ctx, { kind: 'cargo', patientId: appt.patientId, appointmentId: appt.id, concept: `Prestación: ${svcName(db, appt)}`, amount: appt.price })
      return { entityId: appt.id, rev: appt.rev }
    },
  },

  /* Ausente: cargo del 50 % y, si son dos seguidas, el próximo turno exige seña. */
  'appointment.no_show': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      assertOwnPro(db, ctx, appt)
      if (toMs(appt.start) > ctx.now) throw new DomainError('FUTURE_APPOINTMENT', 'El turno todavía no empezó. Si avisa que no viene, cancelalo.')
      transition(appt, 'Ausente', ctx, 'Paciente ausente')
      addMovement(db, ctx, { kind: 'cargo', patientId: appt.patientId, appointmentId: appt.id, concept: `Cargo por ausencia (${CONFIG.lateFeePct} %)`, amount: noShowFee(appt) })
      flagNextForDeposit(db, ctx, appt.patientId)
      return { entityId: appt.id, rev: appt.rev, depositNowRequired: depositRequired(db.appointments, appt.patientId) }
    },
  },

  /* Cancelar: libera el bloque. Con menos de 24 h genera cargo del 50 %. El paciente puede cancelar los suyos. */
  'appointment.cancel': {
    roles: ['recepcion', 'direccion', 'paciente'], entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      if (ctx.actor.role === 'paciente') {
        const own = db.patients.find((p) => p.id === appt.patientId)?.userId === ctx.actor.id
        if (!own) throw new DomainError('FORBIDDEN', 'Solo podés cancelar tus propios turnos.')
      }
      if (toMs(appt.start) <= ctx.now) throw new DomainError('PAST_APPOINTMENT', 'El turno ya empezó: no se puede cancelar.')
      const reason = clean(ctx.data.reason, 200) || (ctx.actor.role === 'paciente' ? 'Cancelado por el paciente desde el portal' : '')
      if (!reason) invalid({ reason: 'Escribí el motivo de la cancelación.' })
      const { late, fee } = cancellationFee(appt, ctx.now)
      if (ctx.data.acceptFee !== undefined && late && !ctx.data.acceptFee)
        throw new DomainError('FEE_NOT_ACCEPTED', 'Para cancelar con menos de 24 horas tenés que aceptar el cargo del 50 %.')
      transition(appt, 'Cancelado', ctx, late ? 'Cancelación con menos de 24 h' : 'Cancelación sin cargo', reason)
      appt.cancelledAt = ctx.nowIso
      appt.cancelReason = reason
      if (late) addMovement(db, ctx, { kind: 'cargo', patientId: appt.patientId, appointmentId: appt.id, concept: `Cancelación con menos de 24 h (${CONFIG.lateFeePct} %)`, amount: fee })
      return { entityId: appt.id, rev: appt.rev, fee }
    },
  },

  /* Reprogramar: el turno original queda Reprogramado y se reserva el nuevo con el mismo precio congelado. */
  'appointment.reschedule': {
    roles: FRONT, entity: 'appointment',
    run(db, ctx) {
      const appt = loadAppt(db, ctx)
      if (toMs(appt.start) <= ctx.now) throw new DomainError('PAST_APPOINTMENT', 'El turno ya empezó: no se puede reprogramar.')
      if (!['Reservado', 'Confirmado'].includes(appt.status)) throw new DomainError('INVALID_TRANSITION', `El turno está «${appt.status}» y no se puede reprogramar.`)
      const next = bookAppointment(db, ctx, {
        patientId: appt.patientId, serviceId: appt.serviceId, professionalId: ctx.data.professionalId || appt.professionalId,
        start: ctx.data.start, roomId: ctx.data.roomId || null, videoLink: appt.videoLink,
      }, { rescheduleOf: appt.id, keepPrice: { amount: appt.price, id: appt.priceId }, requiresDeposit: appt.requiresDeposit, depositMovementId: appt.depositMovementId })
      ctx.fault('after-new-appointment')
      transition(appt, 'Reprogramado', ctx, `Reprogramado al ${formatDate(next.start)} ${formatTime(next.start)}`, clean(ctx.data.reason, 200) || null)
      appt.rescheduledTo = next.id
      return { entityId: appt.id, rev: appt.rev, newAppointmentId: next.id }
    },
  },

  /* Bloqueo de agenda (profesional o consultorio) con motivo. No puede pisar turnos ya reservados. */
  'block.create': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'block',
    run(db, ctx) {
      const d = ctx.data
      const startMs = toMs(d.start)
      const endMs = toMs(d.end)
      const fields = {}
      if (!['professional', 'room'].includes(d.target)) fields.target = 'Elegí qué se bloquea.'
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) fields.end = 'El fin tiene que ser posterior al inicio.'
      else if (!isBlockAligned(startMs) || !isBlockAligned(endMs)) fields.end = 'Usá bloques de 10 minutos.'
      if (clean(d.reason, 120).length < 3) fields.reason = 'Escribí el motivo del bloqueo.'
      if (Object.keys(fields).length) invalid(fields)
      const professionalId = d.target === 'professional' ? find(db.professionals, d.resourceId, 'el profesional').id : null
      const roomId = d.target === 'room' ? find(db.rooms, d.resourceId, 'el consultorio').id : null
      if (ctx.actor.role === 'profesional' && professionalId !== professionalIdOf(db, ctx.actor))
        throw new DomainError('FORBIDDEN', 'Solo podés bloquear tu propia agenda.')
      if (endMs <= ctx.now) throw new DomainError('PAST_SLOT', 'Ese horario ya pasó.')
      const clash = db.appointments.find((a) => occupies(a) && toMs(a.end) > ctx.now &&
        ((professionalId && a.professionalId === professionalId) || (roomId && a.roomId === roomId)) && overlaps(a.start, a.end, startMs, endMs))
      if (clash) throw new DomainError('BLOCK_CLASH', `Hay un turno el ${formatDate(clash.start)} a las ${formatTime(clash.start)} en ese rango. Reprogramalo antes de bloquear.`)
      const block = { id: newId('blq'), professionalId, roomId, start: iso(startMs), end: iso(endMs), reason: clean(d.reason, 120), createdBy: ctx.actor.id, createdAt: ctx.nowIso, liftedAt: null, liftedBy: null, rev: 1 }
      db.blocks.push(block)
      ctx.emit('block', block.id, null, snapshot(block, ['professionalId', 'roomId', 'start', 'end', 'reason']), 'Bloqueo de agenda')
      return { entityId: block.id, rev: 1 }
    },
  },

  'block.lift': {
    roles: ['recepcion', 'direccion', 'profesional'], entity: 'block',
    run(db, ctx) {
      const block = find(db.blocks, ctx.cmd.entityId, 'el bloqueo')
      ctx.expectRev(block, 'bloqueo')
      if (block.liftedAt) throw new DomainError('ALREADY_LIFTED', 'Este bloqueo ya se levantó.')
      if (ctx.actor.role === 'profesional' && block.professionalId !== professionalIdOf(db, ctx.actor))
        throw new DomainError('FORBIDDEN', 'Solo podés levantar bloqueos de tu agenda.')
      const before = snapshot(block, ['liftedAt', 'rev'])
      block.liftedAt = ctx.nowIso
      block.liftedBy = ctx.actor.id
      block.rev += 1
      ctx.emit('block', block.id, before, snapshot(block, ['liftedAt', 'rev']), 'Bloqueo levantado')
      return { entityId: block.id, rev: block.rev }
    },
  },
}

export { METHODS }
