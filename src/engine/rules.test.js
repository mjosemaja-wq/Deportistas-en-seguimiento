import { describe, it, expect } from 'vitest'
import { HOUR, MIN, DAY } from './clock.js'
import { percentOf } from './money.js'
import {
  requestStatus, isRequestOverdue, findConflicts, isWithinBusinessHours, isBlockAligned, priceAt, validateBooking,
  cancellationFee, trailingNoShows, depositRequired, deriveMeasurement, diffMeasurements, balanceOf, needsFollowUp,
} from './rules.js'

// Reloj fijo: lunes 7 de diciembre de 2026, 10:00 hora local.
const NOW = new Date(2026, 11, 7, 10, 0).getTime()
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime()

const services = [
  { id: 'prim', kind: 'primera', modality: 'presencial', duration: 60 },
  { id: 'ctrl', kind: 'control', modality: 'presencial', duration: 30 },
  { id: 'antro', kind: 'antropometria', modality: 'presencial', duration: 30, requiresCert: 'antropometria' },
  { id: 'ctrl-onl', kind: 'control', modality: 'online', duration: 30 },
]
const pro = { id: 'p1', name: 'Pro uno', certifications: [] }
const proCert = { id: 'p2', name: 'Pro dos', certifications: ['antropometria'] }
const patient = { id: 'pac', status: 'activo' }
const appt = (o) => ({ id: Math.random().toString(36), patientId: 'pac', professionalId: 'p1', roomId: 'r1', status: 'Reservado', ...o })

describe('solicitudes', () => {
  it('queda Vencida a las 24 h exactas sin respuesta', () => {
    expect(requestStatus({ status: 'Nueva', createdAt: NOW - 24 * HOUR + MIN }, NOW)).toBe('Nueva')
    expect(requestStatus({ status: 'Nueva', createdAt: NOW - 24 * HOUR }, NOW)).toBe('Vencida')
  })
  it('una respondida no vence, pero registra si fue tarde', () => {
    const r = { status: 'Contactada', createdAt: NOW - 30 * HOUR, respondedAt: NOW - 2 * HOUR }
    expect(requestStatus(r, NOW)).toBe('Contactada')
    expect(isRequestOverdue(r, NOW)).toBe(true)
  })
})

describe('agenda', () => {
  it('horario: lunes a viernes 9-20 y sábado 9-13, en bloques de 10', () => {
    expect(isWithinBusinessHours(at(7, 19, 30), 30)).toBe(true)
    expect(isWithinBusinessHours(at(7, 19, 40), 30)).toBe(false)
    expect(isWithinBusinessHours(at(12, 12, 30), 30)).toBe(true) // sábado
    expect(isWithinBusinessHours(at(12, 12, 40), 30)).toBe(false)
    expect(isWithinBusinessHours(at(13, 10), 30)).toBe(false) // domingo
    expect(isBlockAligned(at(7, 10, 10))).toBe(true)
    expect(isBlockAligned(at(7, 10, 15))).toBe(false)
  })
  it('detecta choque de profesional y de consultorio; online no ocupa consultorio', () => {
    const existing = [appt({ start: at(8, 10), end: at(8, 11) })]
    expect(findConflicts(existing, { professionalId: 'p1', roomId: null, start: at(8, 10, 30), end: at(8, 11) }).professional).toBeTruthy()
    expect(findConflicts(existing, { professionalId: 'p2', roomId: 'r1', start: at(8, 10, 30), end: at(8, 11) }).room).toBeTruthy()
    expect(findConflicts(existing, { professionalId: 'p2', roomId: null, start: at(8, 10, 30), end: at(8, 11) })).toEqual({ professional: null, room: null })
    expect(findConflicts(existing, { professionalId: 'p1', roomId: 'r1', start: at(8, 11), end: at(8, 11, 30) }).professional).toBeNull()
  })
  it('un turno cancelado libera el bloque', () => {
    const existing = [appt({ start: at(8, 10), end: at(8, 11), status: 'Cancelado' })]
    expect(findConflicts(existing, { professionalId: 'p1', roomId: 'r1', start: at(8, 10), end: at(8, 11) }).professional).toBeNull()
  })
})

describe('reserva', () => {
  const base = { patient, professional: proCert, roomId: 'r1', nowMs: NOW, services }
  it('paciente nuevo: solo primera consulta', () => {
    const fails = validateBooking({ ...base, service: services[1], startMs: at(9, 10), appointments: [] })
    expect(fails.map((f) => f.code)).toContain('FIRST_VISIT_REQUIRED')
    expect(validateBooking({ ...base, service: services[0], startMs: at(9, 10), appointments: [] })).toEqual([])
  })
  it('después de la primera atendida, puede controles y no otra primera', () => {
    const appts = [appt({ serviceId: 'prim', status: 'Atendido', start: at(1, 10), end: at(1, 11) })]
    expect(validateBooking({ ...base, service: services[1], startMs: at(9, 10), appointments: appts })).toEqual([])
    expect(validateBooking({ ...base, service: services[0], startMs: at(9, 10), appointments: appts }).map((f) => f.code)).toContain('FIRST_ALREADY_DONE')
  })
  it('antropometría exige certificación', () => {
    const appts = [appt({ serviceId: 'prim', status: 'Atendido', start: at(1, 10), end: at(1, 11) })]
    expect(validateBooking({ ...base, professional: pro, service: services[2], startMs: at(9, 10), appointments: appts }).map((f) => f.code)).toContain('CERT_REQUIRED')
  })
  it('rechaza bloque ocupado y horario pasado', () => {
    const appts = [appt({ serviceId: 'prim', status: 'Atendido', start: at(1, 10), end: at(1, 11) }), appt({ professionalId: 'p2', serviceId: 'ctrl', start: at(9, 10), end: at(9, 10, 30), patientId: 'otro' })]
    const codes = validateBooking({ ...base, service: services[1], startMs: at(9, 10), appointments: appts }).map((f) => f.code)
    expect(codes).toContain('PRO_BUSY')
    expect(validateBooking({ ...base, service: services[0], startMs: NOW - HOUR, appointments: [] }).map((f) => f.code)).toContain('PAST_SLOT')
  })
})

describe('precios, cargos y saldos', () => {
  const prices = [
    { id: 'a', serviceId: 'ctrl', amount: 40000, validFrom: NOW - 100 * DAY },
    { id: 'b', serviceId: 'ctrl', amount: 44000, validFrom: NOW + 10 * DAY },
  ]
  it('usa el precio vigente al momento de agendar', () => {
    expect(priceAt(prices, 'ctrl', NOW).amount).toBe(40000)
    expect(priceAt(prices, 'ctrl', NOW + 10 * DAY).amount).toBe(44000)
  })
  it('50 % redondeado al peso', () => {
    expect(percentOf(35000, 50)).toBe(17500)
    expect(percentOf(25001, 50)).toBe(12501)
  })
  it('cancelar con más de 24 h es sin cargo; con menos, 50 %', () => {
    expect(cancellationFee({ start: NOW + 25 * HOUR, price: 40000 }, NOW)).toEqual({ late: false, fee: 0 })
    expect(cancellationFee({ start: NOW + 23 * HOUR, price: 40000 }, NOW)).toEqual({ late: true, fee: 20000 })
  })
  it('dos ausencias seguidas exigen seña; una atención en el medio corta la racha', () => {
    const a = [appt({ status: 'Atendido', start: at(1, 10) }), appt({ status: 'Ausente', start: at(2, 10) }), appt({ status: 'Ausente', start: at(3, 10) })]
    expect(trailingNoShows(a, 'pac')).toBe(2)
    expect(depositRequired(a, 'pac')).toBe(true)
    a.push(appt({ status: 'Atendido', start: at(4, 10) }))
    expect(depositRequired(a, 'pac')).toBe(false)
  })
  it('el saldo ignora cobros anulados', () => {
    const m = [
      { patientId: 'pac', kind: 'cargo', amount: 40000 },
      { patientId: 'pac', kind: 'cobro', amount: 40000, voided: true },
      { patientId: 'pac', kind: 'cobro', amount: 15000 },
    ]
    expect(balanceOf(m, 'pac')).toEqual({ charges: 40000, payments: 15000, balance: 25000 })
  })
})

describe('mediciones', () => {
  const m1 = { protocol: 'pliegues', values: { weightKg: 80, heightCm: 180, skinfolds: { triceps: 10, subescapular: 12, supraespinal: 8, abdominal: 15, muslo: 14, pantorrilla: 7 }, perimeters: { cintura: 82, cadera: 98 } } }
  it('calcula derivados documentados', () => {
    const d = deriveMeasurement(m1)
    expect(d.bmi).toBe(24.7)
    expect(d.sum6).toBe(66)
    expect(d.fatPct).toBe(12.7) // 5,783 + 0,153 × (10+12+8+15) = 12,668
    expect(d.fatKg).toBe(10.2)
    expect(d.leanKg).toBe(69.8)
    expect(d.whr).toBe(0.84)
  })
  it('diferencia con la anterior, solo números', () => {
    const a = { ...m1, derived: deriveMeasurement(m1) }
    const m2 = { ...m1, values: { ...m1.values, weightKg: 81.5 } }
    const b = { ...m2, derived: deriveMeasurement(m2) }
    expect(diffMeasurements(b, a).weightKg).toBe(1.5)
    expect(diffMeasurements(b, null)).toEqual({})
  })
  it('seguimiento pendiente a los 60 días sin medición', () => {
    const p = { id: 'pac', status: 'activo' }
    expect(needsFollowUp(p, [{ patientId: 'pac', status: 'vigente', takenAt: NOW - 59 * DAY }], NOW)).toBe(false)
    expect(needsFollowUp(p, [{ patientId: 'pac', status: 'vigente', takenAt: NOW - 61 * DAY }], NOW)).toBe(true)
    expect(needsFollowUp({ ...p, status: 'inactivo' }, [], NOW)).toBe(false)
  })
})
