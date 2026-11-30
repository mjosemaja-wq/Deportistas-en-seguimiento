import { buildIcs } from '../engine/ics.js'
import { formatDateLong, formatTime } from '../engine/clock.js'

/** Descarga un archivo generado en el navegador (no se envía nada a ningún servidor). */
export function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** .ics de un turno para el calendario del celular. */
export function downloadAppointmentIcs(a) {
  const where = a.modality === 'online' ? `Online${a.videoLink ? `: ${a.videoLink}` : ''}` : `${a.roomName}, Pulso Nutrición Deportiva (Belgrano, CABA)`
  const ics = buildIcs({
    uid: a.id, start: a.start, end: a.end, title: `${a.serviceName} · Pulso Nutrición Deportiva`, location: where,
    description: `Con ${a.professionalName}.${a.prep ? ` ${a.prep}` : ''}`,
  })
  downloadFile(`turno-${new Date(a.start).toISOString().slice(0, 10)}.ics`, ics, 'text/calendar;charset=utf-8')
}

/** Texto del recordatorio para compartir por WhatsApp (envío manual). */
export function reminderText(a, extra = '') {
  const first = (a.patientName || '').split(' ')[0]
  const place = a.modality === 'online' ? `por videollamada${a.videoLink ? ` (${a.videoLink})` : ''}` : `en ${a.roomName}`
  return `¡Hola ${first}! Te recordamos tu turno de ${a.serviceName.toLowerCase()} el ${formatDateLong(a.start)} a las ${formatTime(a.start)} con ${a.professionalName}, ${place}. ` +
    `Si no podés venir, avisanos con más de 24 horas para no generar cargo.${extra ? ` ${extra}` : ''} Pulso Nutrición Deportiva.`
}
