// Archivo .ics (iCalendar, RFC 5545) para agendar un turno en el calendario del celular.
import { toMs } from './clock.js'

const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Corta líneas largas a 75 octetos aproximados, como pide el formato. */
function fold(line) {
  const out = []
  let rest = line
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}` }
  out.push(rest)
  return out.join('\r\n')
}

export function buildIcs({ uid, start, end, title, location, description, stamp }) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pulso Nutricion Deportiva//Seguimiento//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@pulso-demo`,
    `DTSTAMP:${utc(stamp ?? toMs(start))}`,
    `DTSTART:${utc(toMs(start))}`,
    `DTEND:${utc(toMs(end))}`,
    `SUMMARY:${esc(title)}`,
    location ? `LOCATION:${esc(location)}` : null,
    description ? `DESCRIPTION:${esc(description)}` : null,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Recordatorio de turno', 'TRIGGER:-PT2H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean)
  return `${lines.map(fold).join('\r\n')}\r\n`
}
