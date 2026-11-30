// Informes: solo leen y se recalculan siempre desde los registros de origen (turnos, movimientos,
// solicitudes, mediciones). Cuando no hay datos aplicables devuelven null, nunca 0 %.
import { toMs, startOfDay, addDays, MIN, HOUR } from '../engine/clock.js'
import { CONFIG, OCCUPYING_STATES } from '../engine/catalog.js'
import { requestStatus, responseTimeMs, needsFollowUp, roomOpen, isRequestOverdue } from '../engine/rules.js'

const FRONT = (u) => u?.role === 'recepcion' || u?.role === 'direccion'
const ratio = (num, den) => (den > 0 ? num / den : null)
const inRange = (ms, from, to) => ms >= from && ms < to

/** Minutos de agenda abiertos entre dos fechas según un horario por día de semana. */
function openMinutes(hours, from, to) {
  let total = 0
  for (let d = startOfDay(from); d < to; d = addDays(d, 1)) {
    const r = hours[new Date(d).getDay()]
    if (r) total += r[1] - r[0]
  }
  return total
}
const overlapMin = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / MIN

export function occupancyReport(db, { from, to }) {
  const occ = db.appointments.filter((a) => OCCUPYING_STATES.includes(a.status) && inRange(toMs(a.start), from, to))
  const dur = (a) => (toMs(a.end) - toMs(a.start)) / MIN
  const professionals = db.professionals.map((p) => {
    const blocked = db.blocks.filter((b) => !b.liftedAt && b.professionalId === p.id).reduce((s, b) => s + overlapMin(toMs(b.start), toMs(b.end), from, to), 0)
    const available = Math.max(0, openMinutes(CONFIG.hours, from, to) - blocked)
    const used = occ.filter((a) => a.professionalId === p.id).reduce((s, a) => s + dur(a), 0)
    return { id: p.id, name: p.name, turnos: occ.filter((a) => a.professionalId === p.id).length, usedMin: used, availableMin: available, pct: ratio(used, available) }
  })
  const rooms = db.rooms.map((r) => {
    const blocked = db.blocks.filter((b) => !b.liftedAt && b.roomId === r.id).reduce((s, b) => s + overlapMin(toMs(b.start), toMs(b.end), from, to), 0)
    const available = Math.max(0, openMinutes(r.hours || CONFIG.hours, from, to) - blocked)
    const used = occ.filter((a) => a.roomId === r.id).reduce((s, a) => s + dur(a), 0)
    return { id: r.id, name: r.name, turnos: occ.filter((a) => a.roomId === r.id).length, usedMin: used, availableMin: available, pct: ratio(used, available) }
  })
  return { professionals, rooms, online: occ.filter((a) => a.modality === 'online').length }
}

export function servicesReport(db, { from, to }) {
  const rows = db.services.map((s) => {
    const list = db.appointments.filter((a) => a.serviceId === s.id && inRange(toMs(a.start), from, to))
    return { name: s.name, atendidos: list.filter((a) => a.status === 'Atendido').length, ausentes: list.filter((a) => a.status === 'Ausente').length, cancelados: list.filter((a) => a.status === 'Cancelado').length, agendados: list.filter((a) => ['Reservado', 'Confirmado'].includes(a.status)).length }
  })
  return rows
}

/** Ingresos = suma de cobros NO anulados del período. Detalle y resumen salen de la misma lista. */
export function incomeReport(db, { from, to }) {
  const detail = db.movements
    .filter((m) => m.kind === 'cobro' && !m.voided && inRange(toMs(m.at), from, to))
    .sort((a, b) => toMs(a.at) - toMs(b.at))
    .map((m) => ({ id: m.id, receiptNo: m.receiptNo, at: m.at, patient: db.patients.find((p) => p.id === m.patientId)?.name, concept: m.concept, method: m.method, amount: m.amount }))
  const byMonth = new Map()
  for (const r of detail) {
    const d = new Date(r.at)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const cur = byMonth.get(key) || { month: key, receipts: 0, total: 0 }
    cur.receipts += 1
    cur.total += r.amount
    byMonth.set(key, cur)
  }
  const months = [...byMonth.values()]
  const total = detail.reduce((s, r) => s + r.amount, 0)
  const voidedInPeriod = db.movements.filter((m) => m.kind === 'cobro' && m.voided && inRange(toMs(m.at), from, to))
  // Conciliación independiente: recalcula desde los movimientos sin pasar por el agrupado.
  const sourceTotal = db.movements.reduce((s, m) => (m.kind === 'cobro' && !m.voided && inRange(toMs(m.at), from, to) ? s + m.amount : s), 0)
  return { months, detail, total, voided: { count: voidedInPeriod.length, amount: voidedInPeriod.reduce((s, m) => s + m.amount, 0) }, reconciled: sourceTotal === months.reduce((s, m) => s + m.total, 0) && sourceTotal === total, sourceTotal }
}

export function absenceReport(db, { from, to }) {
  const closed = db.appointments.filter((a) => ['Atendido', 'Ausente'].includes(a.status) && inRange(toMs(a.start), from, to))
  const rows = db.professionals.map((p) => {
    const mine = closed.filter((a) => a.professionalId === p.id)
    const aus = mine.filter((a) => a.status === 'Ausente').length
    return { name: p.name, atendidos: mine.length - aus, ausentes: aus, pct: ratio(aus, mine.length) }
  })
  const aus = closed.filter((a) => a.status === 'Ausente').length
  return { rows, total: { atendidos: closed.length - aus, ausentes: aus, pct: ratio(aus, closed.length) } }
}

/** Tiempo de respuesta: una solicitud vencida (24 h sin respuesta) cuenta como fuera de plazo aunque se responda después. */
export function responseReport(db, { from, to, nowMs }) {
  const rows = db.requests.filter((r) => inRange(toMs(r.createdAt), from, to)).sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt)).map((r) => {
    const rt = responseTimeMs(r)
    return { id: r.id, name: r.name, createdAt: r.createdAt, respondedAt: r.respondedAt, hours: rt === null ? null : Math.round((rt / HOUR) * 10) / 10, status: requestStatus(r, nowMs), overdue: isRequestOverdue(r, nowMs) }
  })
  const answered = rows.filter((r) => r.hours !== null)
  const due = rows.filter((r) => r.hours !== null || r.status === 'Vencida') // las que ya se pueden evaluar
  return {
    rows,
    avgHours: answered.length ? Math.round((answered.reduce((s, r) => s + r.hours, 0) / answered.length) * 10) / 10 : null,
    overdue: rows.filter((r) => r.overdue).length,
    vencidasAbiertas: rows.filter((r) => r.status === 'Vencida').length,
    inTimePct: due.length ? ratio(due.filter((r) => !r.overdue).length, due.length) : null,
  }
}

export function followUpReport(db, nowMs) {
  return db.patients.filter((p) => needsFollowUp(p, db.measurements, nowMs)).map((p) => {
    const own = db.measurements.filter((m) => m.patientId === p.id && m.status === 'vigente')
    const last = own.length ? Math.max(...own.map((m) => toMs(m.takenAt))) : null
    return { id: p.id, name: p.name, professional: db.professionals.find((x) => x.id === p.professionalId)?.name, lastMeasurement: last, days: last ? Math.floor((nowMs - last) / (24 * HOUR)) : null }
  }).sort((a, b) => (a.lastMeasurement ?? 0) - (b.lastMeasurement ?? 0))
}

/** Todos los informes para recepción y dirección. El de seguimiento clínico es solo para dirección. */
export function reports(db, u, { from, to, nowMs }) {
  if (!FRONT(u)) return null
  return {
    occupancy: occupancyReport(db, { from, to }),
    services: servicesReport(db, { from, to }),
    income: incomeReport(db, { from, to }),
    absence: absenceReport(db, { from, to }),
    response: responseReport(db, { from, to, nowMs }),
    followUp: u.role === 'direccion' ? followUpReport(db, nowMs) : null,
  }
}

/** Cierres con conciliación: total del cierre + ajustes aprobados vs. cobros válidos actuales de ese día. */
export function closuresView(db, u) {
  if (!FRONT(u)) return null
  return db.closures.slice().sort((a, b) => toMs(b.date) - toMs(a.date)).map((c) => {
    const day = toMs(c.date)
    const current = db.movements.filter((m) => m.kind === 'cobro' && !m.voided && inRange(toMs(m.at), day, addDays(day, 1))).reduce((s, m) => s + m.amount, 0)
    const adjustments = c.adjustments.reduce((s, a) => s + a.amount, 0)
    return { ...c, adjustmentsTotal: adjustments, reconciledTotal: c.total + adjustments, currentCobros: current, differenceVsCurrent: current - c.total, closedByName: db.users.find((x) => x.id === c.closedBy)?.name }
  })
}

export function proposalsView(db, u) {
  if (!FRONT(u) && u?.role !== 'profesional') return null
  const name = (id) => db.users.find((x) => x.id === id)?.name || '—'
  const pro = (id) => db.professionals.find((x) => x.id === id)?.name || id
  const target = (p) => (p.entity === 'patient' ? db.patients.find((x) => x.id === p.entityId)?.name : p.entity === 'service' ? db.services.find((x) => x.id === p.entityId)?.name : null)
  return db.proposals.slice().sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)).map((p) => ({
    ...p, createdByName: name(p.createdBy), decidedByName: p.decidedBy ? name(p.decidedBy) : null, targetName: target(p),
    changesLabel: p.type === 'patient.reassign' ? `${pro(p.changes.professionalId.from)} → ${pro(p.changes.professionalId.to)}` : null,
  }))
}

/** Registro de auditoría: comandos y eventos. Solo dirección. */
export function auditView(db, u) {
  if (u?.role !== 'direccion') return null
  const name = (id) => db.users.find((x) => x.id === id)?.name || 'Público'
  return {
    commands: db.commands.slice().sort((a, b) => toMs(b.at) - toMs(a.at)).map((c) => ({ ...c, actorName: name(c.actorId) })),
    events: db.events.slice().sort((a, b) => toMs(b.at) - toMs(a.at)).map((e) => ({ ...e, actorName: name(e.actorId) })),
  }
}

export { roomOpen }
