// Cobros y anulaciones. Los movimientos confirmados nunca se borran ni se reescriben:
// una anulación marca el cobro como anulado y agrega un movimiento de anulación vinculado.
import { DomainError } from './store.js'
import { appointmentBalance } from '../engine/rules.js'
import { toMs } from '../engine/clock.js'
import { clean, invalid, find, snapshot, addMovement } from './booking.js'
import { METHODS } from './handlers.agenda.js'

const FRONT = ['recepcion', 'direccion']

export const billingHandlers = {
  /* Cobro por prestación: medio y monto, con recibo correlativo. No se puede cobrar más de lo pendiente. */
  'payment.create': {
    roles: FRONT, entity: 'movement',
    run(db, ctx) {
      const d = ctx.data
      const appt = find(db.appointments, d.appointmentId, 'la prestación')
      if (appt.patientId !== d.patientId) throw new DomainError('MISMATCH', 'La prestación no corresponde a este paciente. Actualizá la pantalla.')
      const amount = Number(d.amount)
      const fields = {}
      if (!Number.isInteger(amount) || amount <= 0) fields.amount = 'Ingresá un monto en pesos enteros mayor a cero.'
      if (!METHODS.includes(d.method)) fields.method = 'Elegí el medio de pago.'
      if (Object.keys(fields).length) invalid(fields)
      const { pending } = appointmentBalance(db.movements, appt.id)
      if (pending <= 0) throw new DomainError('NOTHING_PENDING', 'Esta prestación no tiene saldo pendiente. Actualizá la cuenta.')
      if (amount > pending) invalid({ amount: `El monto supera lo pendiente de esta prestación (${pending.toLocaleString('es-AR')} pesos).` })
      const service = db.services.find((s) => s.id === appt.serviceId)
      const charge = db.movements.filter((m) => m.appointmentId === appt.id && m.kind === 'cargo' && !m.voided).map((m) => m.concept).join(' + ')
      const mv = addMovement(db, ctx, {
        kind: 'cobro', patientId: appt.patientId, appointmentId: appt.id, concept: charge || `Prestación: ${service?.name}`, amount, method: d.method,
        note: clean(d.note, 200) || null, professionalId: appt.professionalId, serviceId: appt.serviceId, serviceDate: appt.start,
      })
      ctx.fault('after-payment')
      return { entityId: mv.id, receiptNo: mv.receiptNo }
    },
  },

  /* Anulación con motivo: el cobro queda visible como anulado y el saldo se corrige. */
  'payment.void': {
    roles: FRONT, entity: 'movement',
    run(db, ctx) {
      const mv = find(db.movements, ctx.cmd.entityId, 'el cobro')
      if (mv.kind !== 'cobro') throw new DomainError('NOT_A_PAYMENT', 'Solo se pueden anular cobros.')
      if (mv.voided) throw new DomainError('ALREADY_VOIDED', `El recibo ${mv.receiptNo} ya estaba anulado.`)
      const reason = clean(ctx.data.reason, 200)
      if (reason.length < 5) invalid({ reason: 'Escribí el motivo de la anulación.' })
      if (mv.isDeposit) {
        const appt = db.appointments.find((a) => a.id === mv.appointmentId)
        if (appt?.status === 'Confirmado' && toMs(appt.start) > ctx.now)
          throw new DomainError('DEPOSIT_IN_USE', 'Esta seña confirmó un turno futuro. Cancelá o reprogramá el turno antes de anular la seña.')
        if (appt && appt.depositMovementId === mv.id) {
          const before = snapshot(appt, ['depositMovementId', 'rev'])
          appt.depositMovementId = null
          appt.rev += 1
          ctx.emit('appointment', appt.id, before, snapshot(appt, ['depositMovementId', 'rev']), 'Seña anulada')
        }
      }
      const before = snapshot(mv, ['voided', 'voidReason'])
      mv.voided = true
      mv.voidedAt = ctx.nowIso
      mv.voidReason = reason
      mv.voidedBy = ctx.actor.id
      ctx.emit('movement', mv.id, before, snapshot(mv, ['voided', 'voidReason']), `Recibo ${mv.receiptNo} anulado`, reason)
      ctx.fault('after-void-mark')
      const link = addMovement(db, ctx, { kind: 'anulacion', patientId: mv.patientId, appointmentId: mv.appointmentId, concept: `Anulación del recibo ${mv.receiptNo}`, amount: mv.amount, voidOf: mv.id, reason })
      return { entityId: mv.id, voidMovementId: link.id }
    },
  },
}
