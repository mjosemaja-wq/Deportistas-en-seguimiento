import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { clock, DAY, HOUR, MIN, addDays, startOfDay } from '../engine/clock.js'
import { useStorage, createMemoryStorage, getState, setSessionUserId, DomainError } from './store.js'
import { execute, setFaultHook } from './commands.js'
import { freeSlots, patientAccount } from './queries.js'
import { appointmentBalance, balanceOf } from '../engine/rules.js'
import { buildIcs } from '../engine/ics.js'

const NOW = new Date(2026, 11, 7, 10, 0).getTime() // lunes 7/12/2026 10:00
let seq = 0
const run = (type, data = {}, entityId, expectedRev, id) => execute({ id: id || `t-${++seq}`, type, data, entityId, expectedRev })
const expectError = (fn, code) => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(DomainError); expect(e.code).toBe(code); return e }
  throw new Error(`Se esperaba ${code}`)
}
const appt = (id) => getState().appointments.find((a) => a.id === id)
const snap = () => JSON.stringify(getState())

/** Primer horario libre desde el día `fromDay` para un profesional y prestación. */
function slot(serviceId, professionalId, fromDay = 1, nowMs = NOW) {
  for (let d = fromDay; d < fromDay + 14; d++) {
    const s = freeSlots(getState(), { serviceId, professionalId, dayMs: addDays(startOfDay(nowMs), d), nowMs })
    if (s.length) return new Date(s[0]).toISOString()
  }
  throw new Error('sin horario')
}
const book = (patientId, serviceId = 's-ctrl', professionalId = 'pro-1', fromDay = 1) =>
  run('appointment.book', { patientId, serviceId, professionalId, start: slot(serviceId, professionalId, fromDay) })

beforeEach(() => {
  clock.set(NOW)
  useStorage(createMemoryStorage())
  setFaultHook(null)
  setSessionUserId('u-rec')
})
afterEach(() => clock.reset())

describe('agenda', () => {
  it('rechaza el segundo turno superpuesto del profesional y explica el motivo', () => {
    const start = slot('s-ctrl', 'pro-1')
    run('appointment.book', { patientId: 'pac-05', serviceId: 's-ctrl', professionalId: 'pro-1', start })
    const e = expectError(() => run('appointment.book', { patientId: 'pac-11', serviceId: 's-ctrl', professionalId: 'pro-1', start }), 'PRO_BUSY')
    expect(e.message).toMatch(/Elegí otro horario/)
  })

  it('un bloqueo con motivo impide reservar y no puede pisar un turno existente', () => {
    const day = addDays(startOfDay(NOW), 2)
    const free = freeSlots(getState(), { serviceId: 's-ctrl', professionalId: 'pro-1', dayMs: day, nowMs: NOW })
    const start = free[0]
    run('block.create', { target: 'professional', resourceId: 'pro-1', start: new Date(start).toISOString(), end: new Date(start + 30 * MIN).toISOString(), reason: 'Congreso' })
    const e = expectError(() => run('appointment.book', { patientId: 'pac-05', serviceId: 's-ctrl', professionalId: 'pro-1', start: new Date(start).toISOString() }), 'PRO_BLOCKED')
    expect(e.message).toMatch(/Congreso/)
    const taken = getState().appointments.find((a) => a.status === 'Reservado' && a.professionalId === 'pro-1' && new Date(a.start).getTime() > NOW)
    expectError(() => run('block.create', { target: 'professional', resourceId: 'pro-1', start: taken.start, end: taken.end, reason: 'Trámite' }), 'BLOCK_CLASH')
  })

  it('antropometría no se agenda con la dirección (sin certificación)', () => {
    expectError(() => run('appointment.book', { patientId: 'pac-13', serviceId: 's-antro', professionalId: 'pro-dir', start: slot('s-antro', 'pro-dir') }), 'CERT_REQUIRED')
  })

  it('caso de aceptación: el próximo control de Tomás exige seña antes de confirmarse', () => {
    const next = getState().appointments.find((a) => a.patientId === 'pac-01' && a.status === 'Reservado')
    const e = expectError(() => run('appointment.confirm', {}, next.id, next.rev), 'DEPOSIT_REQUIRED')
    expect(e.message).toMatch(/seña/)
    const r = run('appointment.deposit', { method: 'Transferencia' }, next.id, next.rev)
    expect(r.receiptNo).toBe('0046') // correlativo después de los 45 de la semilla
    const after = appt(next.id)
    run('appointment.confirm', {}, after.id, after.rev)
    expect(appt(next.id).status).toBe('Confirmado')
  })

  it('cancelar con más de 24 h es sin cargo; con menos genera 50 %', () => {
    const early = book('pac-05', 's-ctrl', 'pro-1', 3)
    run('appointment.cancel', { reason: 'Viaje' }, early.entityId, early.rev)
    expect(appointmentBalance(getState().movements, early.entityId).charges).toBe(0)
    const soon = book('pac-05', 's-ctrl', 'pro-1', 1)
    const a = appt(soon.entityId)
    clock.set(new Date(a.start).getTime() - 3 * HOUR)
    const r = run('appointment.cancel', { reason: 'Se enfermó' }, a.id, a.rev)
    expect(r.fee).toBe(20000)
    expect(appt(a.id).status).toBe('Cancelado')
  })

  it('el paciente cancela sus turnos desde el portal, pero no los de otro', () => {
    const mine = getState().appointments.find((a) => a.patientId === 'pac-02' && a.status === 'Reservado' && new Date(a.start).getTime() > NOW)
      || appt(book('pac-02', 's-ctrl', 'pro-2').entityId)
    const other = appt(book('pac-05').entityId)
    setSessionUserId('u-pac2')
    expectError(() => run('appointment.cancel', {}, other.id, other.rev), 'FORBIDDEN')
    run('appointment.cancel', { acceptFee: true }, mine.id, mine.rev)
    expect(appt(mine.id).status).toBe('Cancelado')
  })

  it('dos ausencias seguidas: dos cargos del 50 % y el próximo turno queda exigiendo seña', () => {
    const a1 = book('pac-05', 's-ctrl', 'pro-1', 1)
    const a2 = book('pac-05', 's-ctrl', 'pro-1', 2)
    const a3 = book('pac-05', 's-ctrl', 'pro-1', 5)
    expect(appt(a3.entityId).requiresDeposit).toBe(false)
    clock.set(new Date(appt(a2.entityId).end).getTime())
    for (const id of [a1.entityId, a2.entityId]) run('appointment.no_show', {}, id, appt(id).rev)
    expect(appointmentBalance(getState().movements, a1.entityId).charges).toBe(20000)
    expect(appointmentBalance(getState().movements, a2.entityId).charges).toBe(20000)
    expect(appt(a3.entityId).requiresDeposit).toBe(true)
  })

  it('reprogramar libera el bloque original y conserva el precio congelado', () => {
    const r = book('pac-05', 's-ctrl', 'pro-1', 1)
    const old = appt(r.entityId)
    const target = slot('s-ctrl', 'pro-1', 4)
    const res = run('appointment.reschedule', { start: target }, old.id, old.rev)
    expect(appt(old.id).status).toBe('Reprogramado')
    expect(appt(res.newAppointmentId).price).toBe(old.price)
    // el bloque anterior quedó libre para otro paciente
    run('appointment.book', { patientId: 'pac-11', serviceId: 's-ctrl', professionalId: 'pro-1', start: old.start })
  })

  it('un aumento con vigencia futura no cambia turnos ya agendados', () => {
    const before = book('pac-05', 's-ctrl', 'pro-1', 12) // agendado hoy, para dentro de 12 días
    expect(appt(before.entityId).price).toBe(40000)
    clock.set(NOW + 11 * DAY) // ya rige el aumento a 44.000
    const after = run('appointment.book', { patientId: 'pac-11', serviceId: 's-ctrl', professionalId: 'pro-1', start: slot('s-ctrl', 'pro-1', 2, NOW + 11 * DAY) })
    expect(appt(after.entityId).price).toBe(44000)
    expect(appt(before.entityId).price).toBe(40000)
  })

  it('error a mitad de registrar la seña: no queda cobro ni cambio en el turno', () => {
    const next = getState().appointments.find((a) => a.patientId === 'pac-01' && a.status === 'Reservado')
    const s = snap()
    setFaultHook((step) => step === 'after-deposit-movement')
    expectError(() => run('appointment.deposit', { method: 'Efectivo' }, next.id, next.rev), 'FAULT_INJECTED')
    expect(snap()).toBe(s)
  })
})

describe('cobros', () => {
  const pendingAppt = () => {
    const db = getState()
    return db.appointments.find((a) => a.status === 'Atendido' && appointmentBalance(db.movements, a.id).pending > 0)
  }

  it('cada cobro tiene recibo correlativo y no puede superar lo pendiente', () => {
    const a = pendingAppt()
    const { pending } = appointmentBalance(getState().movements, a.id)
    expectError(() => run('payment.create', { patientId: a.patientId, appointmentId: a.id, amount: pending + 1, method: 'Efectivo' }), 'VALIDATION')
    const r1 = run('payment.create', { patientId: a.patientId, appointmentId: a.id, amount: 10000, method: 'Efectivo' })
    const r2 = run('payment.create', { patientId: a.patientId, appointmentId: a.id, amount: pending - 10000, method: 'Débito' })
    expect([r1.receiptNo, r2.receiptNo]).toEqual(['0046', '0047'])
    expect(appointmentBalance(getState().movements, a.id).pending).toBe(0)
  })

  it('la anulación deja el cobro visible como anulado, agrega el vínculo y corrige el saldo', () => {
    const a = pendingAppt()
    const before = balanceOf(getState().movements, a.patientId).balance
    const { pending } = appointmentBalance(getState().movements, a.id)
    const p = run('payment.create', { patientId: a.patientId, appointmentId: a.id, amount: pending, method: 'Efectivo' })
    expect(balanceOf(getState().movements, a.patientId).balance).toBe(before - pending)
    const cmd = { id: 'void-1', type: 'payment.void', entityId: p.entityId, data: { reason: 'Se cobró dos veces' } }
    execute(cmd)
    const again = execute(cmd) // mismo id, mismos datos: no anula otra vez
    expect(again.replayed).toBe(true)
    const db = getState()
    const mv = db.movements.find((m) => m.id === p.entityId)
    expect(mv.voided).toBe(true)
    expect(db.movements.filter((m) => m.voidOf === mv.id)).toHaveLength(1)
    expect(balanceOf(db.movements, a.patientId).balance).toBe(before)
    expectError(() => run('payment.void', { reason: 'Otra vez' }, p.entityId), 'ALREADY_VOIDED')
  })

  it('la cuenta del paciente lista prestaciones sin cobrar y cargos; otro paciente no la ve', () => {
    const acc = patientAccount(getState(), getState().users.find((u) => u.id === 'u-rec'), 'pac-01', NOW)
    expect(acc.balance).toBe(40000) // dos ausencias de Tomás
    expect(acc.pendingItems).toHaveLength(2)
    const sofia = getState().users.find((u) => u.id === 'u-pac2')
    expect(patientAccount(getState(), sofia, 'pac-01', NOW)).toBeNull()
  })
})

describe('catálogo', () => {
  beforeEach(() => setSessionUserId('u-dir'))

  it('la primera consulta dura 60 minutos y la antropometría no puede ser online', () => {
    const e = expectError(() => run('service.save', { name: 'Primera exprés', line: 'Nutrición deportiva', kind: 'primera', modality: 'presencial', duration: 40, price: 30000 }), 'VALIDATION')
    expect(e.details.fields.duration).toMatch(/60/)
    expectError(() => run('service.save', { name: 'Antro online', line: 'Antropometría', kind: 'antropometria', modality: 'online', duration: 30, price: 1 }), 'VALIDATION')
  })

  it('el precio no puede regir desde el pasado; la baja deja de ofrecer la prestación', () => {
    expectError(() => run('price.add', { serviceId: 's-bio', amount: 27000, validFrom: new Date(NOW - 2 * DAY).toISOString() }), 'VALIDATION')
    run('price.add', { serviceId: 's-bio', amount: 27000, validFrom: new Date(NOW + 20 * DAY).toISOString() })
    const svc = getState().services.find((s) => s.id === 's-bio')
    run('service.set_active', { active: false }, svc.id, svc.rev)
    setSessionUserId('u-rec')
    expectError(() => run('appointment.book', { patientId: 'pac-04', serviceId: 's-bio', professionalId: 'pro-dir', start: slot('s-ctrl', 'pro-dir') }), 'SERVICE_INACTIVE')
  })

  it('recepción no puede cambiar precios', () => {
    setSessionUserId('u-rec')
    expectError(() => run('price.add', { serviceId: 's-bio', amount: 1, validFrom: new Date(NOW + DAY).toISOString() }), 'FORBIDDEN')
  })
})

describe('calendario .ics', () => {
  it('genera un evento válido con fin de línea CRLF', () => {
    const ics = buildIcs({ uid: 'tur-1', start: Date.UTC(2026, 11, 9, 21, 0), end: Date.UTC(2026, 11, 9, 21, 30), title: 'Control, Pulso', location: 'Consultorio 1; Belgrano' })
    expect(ics).toContain('DTSTART:20261209T210000Z')
    expect(ics).toContain('LOCATION:Consultorio 1\\; Belgrano')
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR')
  })
})
