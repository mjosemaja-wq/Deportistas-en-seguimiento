// Reloj único del sistema. Las pruebas lo fijan para que los cálculos sean reproducibles.
export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

let fixed = null

export const clock = {
  now: () => (fixed ?? Date.now()),
  set(ms) { fixed = typeof ms === 'number' ? ms : new Date(ms).getTime() },
  reset() { fixed = null },
}

export const toMs = (d) => (typeof d === 'number' ? d : new Date(d).getTime())
export const iso = (ms) => new Date(ms).toISOString()

/** Medianoche local del día que contiene `ms`. */
export function startOfDay(ms) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Suma días de calendario respetando la hora local (evita saltos por cambio de horario). */
export function addDays(ms, days) {
  const d = new Date(ms)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** Fecha local en minutos desde medianoche. */
export function minutesOfDay(ms) {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}

const fmtDate = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit' })
const fmtDateLong = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtTime = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const fmtDateTime = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

export const formatDate = (d) => fmtDate.format(new Date(toMs(d)))
export const formatDateLong = (d) => fmtDateLong.format(new Date(toMs(d)))
export const formatTime = (d) => fmtTime.format(new Date(toMs(d)))
export const formatDateTime = (d) => fmtDateTime.format(new Date(toMs(d)))

/** "hace 3 h", "hace 2 días" — para antigüedad de solicitudes. */
export function formatAge(fromMs, nowMs = clock.now()) {
  const diff = Math.max(0, nowMs - toMs(fromMs))
  if (diff < HOUR) return `hace ${Math.max(1, Math.round(diff / MIN))} min`
  if (diff < DAY) return `hace ${Math.floor(diff / HOUR)} h`
  const days = Math.floor(diff / DAY)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

/** Duración legible: "26 h 10 min". */
export function formatDuration(ms) {
  const totalMin = Math.round(ms / MIN)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
