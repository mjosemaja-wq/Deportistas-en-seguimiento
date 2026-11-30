// Motor de reglas puro: sin React, sin almacenamiento. Recibe datos y el instante "ahora".
// La capa de base de datos (src/db) llama a estas funciones dentro de cada transacción.
import { CONFIG, OCCUPYING_STATES, CURRENT_PLAN_STATES } from './catalog.js'
import { HOUR, DAY, MIN, toMs, minutesOfDay } from './clock.js'
import { percentOf } from './money.js'

/* ───────────── Solicitudes ───────────── */

/** Estado visible de una solicitud. "Vencida" se deriva: Nueva sin respuesta a las 24 h. */
export function requestStatus(req, nowMs) {
  if (req.status === 'Nueva' && nowMs - toMs(req.createdAt) >= CONFIG.requestSlaHours * HOUR) return 'Vencida'
  return req.status
}

/** Tiempo de respuesta: null si todavía no se respondió. */
export function responseTimeMs(req) {
  if (!req.respondedAt) return null
  return toMs(req.respondedAt) - toMs(req.createdAt)
}

/** ¿Se respondió (o se está respondiendo) fuera del plazo de 24 h? */
export function isRequestOverdue(req, nowMs) {
  const limit = toMs(req.createdAt) + CONFIG.requestSlaHours * HOUR
  const answeredAt = req.respondedAt ? toMs(req.respondedAt) : nowMs
  return answeredAt >= limit
}

/** Milisegundos que quedan para vencer (negativo si ya venció). */
export function msUntilDue(req, nowMs) {
  return toMs(req.createdAt) + CONFIG.requestSlaHours * HOUR - nowMs
}

/* ───────────── Agenda ───────────── */

export const overlaps = (aStart, aEnd, bStart, bEnd) => toMs(aStart) < toMs(bEnd) && toMs(bStart) < toMs(aEnd)

export const occupies = (appt) => OCCUPYING_STATES.includes(appt.status)

/**
 * Busca turnos que chocan con el candidato.
 * Un profesional no puede tener dos turnos superpuestos; un consultorio tampoco.
 * Los turnos online no ocupan consultorio.
 */
export function findConflicts(appointments, cand) {
  const result = { professional: null, room: null }
  for (const a of appointments) {
    if (a.id === cand.id || !occupies(a)) continue
    if (!overlaps(a.start, a.end, cand.start, cand.end)) continue
    if (a.professionalId === cand.professionalId && !result.professional) result.professional = a
    if (cand.roomId && a.roomId === cand.roomId && !result.room) result.room = a
  }
  return result
}

/** Bloqueos vigentes (capacitación, mantenimiento…) tratados como ocupación de agenda. */
export function blocksAsBusy(blocks = []) {
  return blocks.filter((b) => !b.liftedAt).map((b) => ({
    id: b.id, professionalId: b.professionalId || null, roomId: b.roomId || null, start: b.start, end: b.end, status: 'Reservado', isBlock: true, reason: b.reason,
  }))
}

/** ¿El consultorio está abierto todo el bloque? Cada consultorio tiene su horario. */
export function roomOpen(room, startMs, durationMin) {
  if (!room || room.active === false) return false
  const hours = room.hours || CONFIG.hours
  const range = hours[new Date(startMs).getDay()]
  if (!range) return false
  const from = minutesOfDay(startMs)
  return from >= range[0] && from + durationMin <= range[1]
}

/** Primer consultorio abierto y libre para el bloque, o null si no queda ninguno. */
export function firstFreeRoom(rooms, busy, start, end, ignoreId) {
  const dur = (toMs(end) - toMs(start)) / MIN
  return rooms.find((r) => roomOpen(r, toMs(start), dur) && !busy.some((a) =>
    a.id !== ignoreId && occupies(a) && a.roomId === r.id && overlaps(a.start, a.end, start, end))) || null
}

export function isBlockAligned(startMs) {
  const d = new Date(startMs)
  return d.getSeconds() === 0 && d.getMilliseconds() === 0 && d.getMinutes() % CONFIG.blockMinutes === 0
}

/** El turno entero tiene que caer dentro del horario del día. */
export function isWithinBusinessHours(startMs, durationMin) {
  const day = new Date(startMs).getDay()
  const range = CONFIG.hours[day]
  if (!range) return false
  const from = minutesOfDay(startMs)
  return from >= range[0] && from + durationMin <= range[1]
}

/** Bloques de inicio posibles de un día para una duración dada. */
export function daySlots(dayStartMs, durationMin) {
  const range = CONFIG.hours[new Date(dayStartMs).getDay()]
  if (!range) return []
  const slots = []
  for (let m = range[0]; m + durationMin <= range[1]; m += CONFIG.blockMinutes) slots.push(dayStartMs + m * MIN)
  return slots
}

/* ───────────── Precios ───────────── */

/** Precio vigente de una prestación en un instante: el de vigencia más reciente que ya empezó. */
export function priceAt(prices, serviceId, atMs) {
  const candidates = prices
    .filter((p) => p.serviceId === serviceId && toMs(p.validFrom) <= atMs)
    .sort((a, b) => toMs(b.validFrom) - toMs(a.validFrom))
  return candidates[0] || null
}

/* ───────────── Historial del paciente ───────────── */

const byStart = (a, b) => toMs(a.start) - toMs(b.start)

export function hasAttendedFirstVisit(appointments, services, patientId) {
  return appointments.some((a) => a.patientId === patientId && a.status === 'Atendido' &&
    services.find((s) => s.id === a.serviceId)?.kind === 'primera')
}

export function hasActiveFirstVisit(appointments, services, patientId) {
  return appointments.some((a) => a.patientId === patientId && ['Reservado', 'Confirmado'].includes(a.status) &&
    services.find((s) => s.id === a.serviceId)?.kind === 'primera')
}

/** Ausencias seguidas al final del historial cerrado (Atendido o Ausente), sin contadores guardados. */
export function trailingNoShows(appointments, patientId) {
  const closed = appointments.filter((a) => a.patientId === patientId && ['Atendido', 'Ausente'].includes(a.status)).sort(byStart)
  let n = 0
  for (let i = closed.length - 1; i >= 0 && closed[i].status === 'Ausente'; i--) n++
  return n
}

export const depositRequired = (appointments, patientId) =>
  trailingNoShows(appointments, patientId) >= CONFIG.consecutiveNoShowsForDeposit

/* ───────────── Validación de reserva ───────────── */

/**
 * Valida un turno candidato. Devuelve una lista de fallas (vacía si se puede reservar).
 * ctx: { patient, service, professional, roomId, startMs, nowMs, appointments, services, rooms }
 */
export function validateBooking(ctx) {
  const { patient, service, professional, startMs, nowMs, appointments, services } = ctx
  const fails = []
  const fail = (code, message, field) => fails.push({ code, message, field })

  if (!patient) fail('PATIENT_MISSING', 'Elegí un paciente.', 'patientId')
  if (!service) fail('SERVICE_MISSING', 'Elegí una prestación.', 'serviceId')
  if (!professional) fail('PRO_MISSING', 'Elegí un profesional.', 'professionalId')
  if (fails.length) return fails
  const busy = ctx.busy || appointments
  if (patient.status !== 'activo') fail('PATIENT_INACTIVE', 'El paciente está inactivo. Reactivalo antes de agendar.', 'patientId')
  if (service.active === false) fail('SERVICE_INACTIVE', 'Esta prestación está dada de baja. Elegí otra.', 'serviceId')

  // Regla 2: primera vez
  const attendedFirst = hasAttendedFirstVisit(appointments, services, patient.id)
  if (service.kind === 'primera') {
    if (attendedFirst) fail('FIRST_ALREADY_DONE', 'Este paciente ya tuvo su primera consulta. Agendá un control.', 'serviceId')
    else if (hasActiveFirstVisit(appointments, services, patient.id) && !ctx.rescheduleOf)
      fail('FIRST_ALREADY_BOOKED', 'Ya tiene una primera consulta reservada. Reprogramala si necesitás otro horario.', 'serviceId')
  } else if (!attendedFirst) {
    fail('FIRST_VISIT_REQUIRED', 'Un paciente nuevo empieza con la primera consulta de 60 minutos. Después puede agendar controles.', 'serviceId')
  }

  // Regla 3: requisitos
  if (service.requiresCert && !(professional.certifications || []).includes(service.requiresCert))
    fail('CERT_REQUIRED', `${professional.name} no tiene cargada la certificación de antropometría. Elegí otra profesional.`, 'professionalId')
  if (service.modality === 'online' && ['antropometria', 'bioimpedancia'].includes(service.kind))
    fail('NOT_ONLINE', 'La antropometría y la bioimpedancia no se pueden hacer online.', 'serviceId')
  if (patient.onlineOnly && service.modality === 'presencial')
    fail('PATIENT_ONLINE_ONLY', 'Este paciente se atiende solo online. Elegí una prestación online.', 'serviceId')

  // Horario
  const endMs = startMs + service.duration * MIN
  if (startMs <= nowMs) fail('PAST_SLOT', 'Ese horario ya pasó. Elegí uno a futuro.', 'start')
  if (!isBlockAligned(startMs)) fail('NOT_ALIGNED', 'Los turnos empiezan en bloques de 10 minutos.', 'start')
  if (!isWithinBusinessHours(startMs, service.duration))
    fail('OUT_OF_HOURS', 'Fuera del horario: lunes a viernes de 9 a 20 y sábados de 9 a 13.', 'start')

  // Regla 1: superposición
  const cand = { id: ctx.rescheduleOf, professionalId: professional.id, roomId: service.modality === 'presencial' ? ctx.roomId : null, start: startMs, end: endMs }
  if (service.modality === 'presencial' && !ctx.roomId)
    fail('ROOM_FULL', 'No queda consultorio libre y abierto en ese horario. Elegí otro.', 'start')
  if (service.modality === 'presencial' && ctx.roomId && ctx.rooms) {
    const room = ctx.rooms.find((r) => r.id === ctx.roomId)
    if (!roomOpen(room, startMs, service.duration)) fail('ROOM_CLOSED', `${room?.name || 'El consultorio'} está cerrado en ese horario. Elegí otro horario u otro consultorio.`, 'start')
  }
  const c = findConflicts(busy.filter((a) => a.id !== ctx.rescheduleOf), cand)
  if (c.professional?.isBlock) fail('PRO_BLOCKED', `La agenda del profesional está bloqueada en ese horario (${c.professional.reason}). Elegí otro.`, 'start')
  else if (c.professional) fail('PRO_BUSY', 'Ese bloque se ocupó recién para este profesional. Elegí otro horario.', 'start')
  if (c.room?.isBlock) fail('ROOM_BLOCKED', `El consultorio está bloqueado en ese horario (${c.room.reason}). Elegí otro.`, 'start')
  else if (c.room) fail('ROOM_BUSY', 'Ese consultorio ya está ocupado en ese horario. Elegí otro horario u otro consultorio.', 'start')
  return fails
}

/* ───────────── Cancelación y ausencia ───────────── */

/** Cargo por cancelar: sin cargo con más de 24 h; si no, 50 % del precio congelado. */
export function cancellationFee(appt, nowMs) {
  const late = toMs(appt.start) - nowMs <= CONFIG.cancelFreeHours * HOUR
  return { late, fee: late ? percentOf(appt.price, CONFIG.lateFeePct) : 0 }
}

export const noShowFee = (appt) => percentOf(appt.price, CONFIG.lateFeePct)
export const depositAmount = (appt) => percentOf(appt.price, CONFIG.depositPct)

/* ───────────── Saldos ───────────── */

/** Saldo deudor = cargos vigentes − cobros vigentes. Se recalcula siempre desde los movimientos. */
export function balanceOf(movements, patientId) {
  let charges = 0
  let payments = 0
  for (const m of movements) {
    if (m.patientId !== patientId || m.voided) continue
    if (m.kind === 'cargo') charges += m.amount
    if (m.kind === 'cobro') payments += m.amount
  }
  return { charges, payments, balance: charges - payments }
}

/** Lo que falta cobrar de un turno: cargos vinculados − cobros vinculados (sin anulados). */
export function appointmentBalance(movements, appointmentId) {
  let charges = 0
  let payments = 0
  for (const m of movements) {
    if (m.appointmentId !== appointmentId || m.voided) continue
    if (m.kind === 'cargo') charges += m.amount
    if (m.kind === 'cobro') payments += m.amount
  }
  return { charges, payments, pending: charges - payments }
}

/** Próximo número de recibo: siempre se deriva de los cobros existentes (anulados incluidos). */
export function nextReceiptNo(movements) {
  const max = movements.filter((m) => m.kind === 'cobro' && m.receiptNo).reduce((acc, m) => Math.max(acc, Number(m.receiptNo)), 0)
  return String(max + 1).padStart(4, '0')
}

/* ───────────── Planes ───────────── */

export const currentPlan = (plans, patientId) =>
  plans.find((p) => p.patientId === patientId && CURRENT_PLAN_STATES.includes(p.status)) || null

/* ───────────── Mediciones ───────────── */

const round = (x, dec) => {
  const f = 10 ** dec
  return Math.round((x + Number.EPSILON) * f) / f
}

/**
 * Valores derivados (documentados en el README):
 *  IMC = peso / talla²                                     (1 decimal)
 *  Σ6 pliegues = tríceps + subescapular + supraespinal + abdominal + muslo + pantorrilla (mm, 1 dec.)
 *  % grasa (Faulkner) = 5,783 + 0,153 × (tríceps + subescapular + supraespinal + abdominal)   (1 dec.)
 *  % grasa por bioimpedancia = valor leído del equipo
 *  Masa grasa = peso × %grasa / 100 ; Masa libre de grasa = peso − masa grasa   (kg, 1 dec.)
 *  Índice cintura/cadera = cintura / cadera   (2 decimales)
 */
export function deriveMeasurement(m) {
  const d = {}
  const v = m.values || {}
  if (v.weightKg && v.heightCm) d.bmi = round(v.weightKg / (v.heightCm / 100) ** 2, 1)
  const s = v.skinfolds || {}
  const six = SKINFOLDS
  if (m.protocol === 'pliegues' && six.every((k) => typeof s[k] === 'number')) {
    d.sum6 = round(six.reduce((acc, k) => acc + s[k], 0), 1)
    d.fatPct = round(5.783 + 0.153 * (s.triceps + s.subescapular + s.supraespinal + s.abdominal), 1)
  }
  if (m.protocol === 'bioimpedancia' && typeof v.bioFatPct === 'number') d.fatPct = round(v.bioFatPct, 1)
  if (typeof d.fatPct === 'number' && v.weightKg) {
    d.fatKg = round((v.weightKg * d.fatPct) / 100, 1)
    d.leanKg = round(v.weightKg - d.fatKg, 1)
  }
  const p = v.perimeters || {}
  if (p.cintura && p.cadera) d.whr = round(p.cintura / p.cadera, 2)
  return d
}

/** Rangos válidos (datos plausibles de un adulto). Fuera de rango se rechaza: suele ser un error de carga o de unidad. */
export const MEASUREMENT_RANGES = {
  weightKg: [30, 200, 'kg', 'Peso'],
  heightCm: [120, 220, 'cm', 'Talla'],
  skinfold: [2, 60, 'mm', 'Pliegue'],
  perimeter: [15, 200, 'cm', 'Perímetro'],
  diameter: [3, 15, 'cm', 'Diámetro'],
  bioFatPct: [3, 60, '%', '% de grasa'],
}
export const SKINFOLDS = ['triceps', 'subescapular', 'supraespinal', 'abdominal', 'muslo', 'pantorrilla']
export const PERIMETERS = ['cintura', 'cadera', 'brazo', 'muslo', 'pantorrilla']
export const DIAMETERS = ['humero', 'femur', 'muneca']

/** Valida una medición cargada a mano. Devuelve { campo: mensaje } (vacío si está bien). */
export function validateMeasurement(m) {
  const f = {}
  const v = m.values || {}
  const check = (key, value, rangeKey, label) => {
    const [min, max, unit, name] = MEASUREMENT_RANGES[rangeKey]
    if (typeof value !== 'number' || !Number.isFinite(value)) { f[key] = `Falta ${label || name.toLowerCase()}.`; return }
    if (value < min || value > max) f[key] = `${label || name}: ${value} ${unit} está fuera del rango esperado (${min} a ${max} ${unit}). Revisá el valor y la unidad.`
  }
  if (!['pliegues', 'bioimpedancia', 'basica'].includes(m.protocol)) f.protocol = 'Elegí el protocolo.'
  check('weightKg', v.weightKg, 'weightKg')
  check('heightCm', v.heightCm, 'heightCm')
  if (m.protocol === 'pliegues') for (const k of SKINFOLDS) check(`skinfolds.${k}`, v.skinfolds?.[k], 'skinfold', `Pliegue ${k}`)
  if (m.protocol === 'bioimpedancia') check('bioFatPct', v.bioFatPct, 'bioFatPct')
  for (const k of PERIMETERS) if (v.perimeters?.[k] !== undefined) check(`perimeters.${k}`, v.perimeters[k], 'perimeter', `Perímetro ${k}`)
  for (const k of DIAMETERS) if (v.diameters?.[k] !== undefined) check(`diameters.${k}`, v.diameters[k], 'diameter', `Diámetro ${k}`)
  return f
}

/** Diferencias numéricas entre dos mediciones (actual − anterior). Solo datos, sin juicios. */
export function diffMeasurements(curr, prev) {
  if (!prev) return {}
  const out = {}
  const fields = [['weightKg', curr.values?.weightKg, prev.values?.weightKg, 1]]
  for (const k of ['bmi', 'sum6', 'fatPct', 'fatKg', 'leanKg', 'whr'])
    fields.push([k, curr.derived?.[k], prev.derived?.[k], k === 'whr' ? 2 : 1])
  for (const [k, a, b, dec] of fields) if (typeof a === 'number' && typeof b === 'number') out[k] = round(a - b, dec)
  return out
}

/** Pacientes activos sin medición en los últimos 60 días (o nunca medidos). */
export function needsFollowUp(patient, measurements, nowMs) {
  if (patient.status !== 'activo') return false
  const own = measurements.filter((m) => m.patientId === patient.id && m.status === 'vigente')
  if (!own.length) return true
  const last = Math.max(...own.map((m) => toMs(m.takenAt)))
  return nowMs - last > CONFIG.followUpDays * DAY
}
