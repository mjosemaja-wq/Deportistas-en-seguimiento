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

/** CSV con separador «;» (Excel en español) y BOM para que respete los acentos. Mismas filas que la tabla. */
export function downloadCsv(filename, headers, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [headers, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
  downloadFile(filename, `﻿${csv}\r\n`, 'text/csv;charset=utf-8')
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** Plan publicado como HTML autónomo, para el envío por descarga en el seguimiento online. */
export function downloadPlan(plan, patientName) {
  const meals = (plan.meals || []).map((m) => `<tr><td>${esc(m.time)}</td><td><strong>${esc(m.name)}</strong><br>${esc(m.description)}</td></tr>`).join('')
  const html = `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><title>${esc(plan.title)}</title>
<style>body{font-family:system-ui,sans-serif;color:#1C2B36;max-width:680px;margin:32px auto;padding:0 16px}h1{color:#13315C}td{padding:8px;border-bottom:1px solid #E4EDF2;vertical-align:top}.k{display:inline-block;margin-right:16px}.k b{font-size:22px;color:#0B6E4F}</style></head><body>
<p>Pulso Nutrición Deportiva · ${esc(patientName)}</p><h1>${esc(plan.title)}</h1><p>Versión ${plan.version}${plan.publishedAt ? ` · publicada el ${esc(new Date(plan.publishedAt).toLocaleDateString('es-AR'))}` : ''}</p>
<p><span class="k"><b>${esc(plan.kcal)}</b> kcal/día</span><span class="k"><b>${esc(plan.proteinGkg)}</b> g/kg proteína</span><span class="k"><b>${esc(plan.choGkg)}</b> g/kg carbohidratos</span></p>
<table>${meals}</table>${plan.patientMessage ? `<p>${esc(plan.patientMessage)}</p>` : ''}
<p style="font-size:12px;color:#5b6b78">Plan definido por tu profesional. Documento de demostración con datos de ejemplo.</p></body></html>`
  downloadFile(`plan-v${plan.version}.html`, html, 'text/html;charset=utf-8')
}

/** Texto del recordatorio para compartir por WhatsApp (envío manual). */
export function reminderText(a, extra = '') {
  const first = (a.patientName || '').split(' ')[0]
  const place = a.modality === 'online' ? `por videollamada${a.videoLink ? ` (${a.videoLink})` : ''}` : `en ${a.roomName}`
  return `¡Hola ${first}! Te recordamos tu turno de ${a.serviceName.toLowerCase()} el ${formatDateLong(a.start)} a las ${formatTime(a.start)} con ${a.professionalName}, ${place}. ` +
    `Si no podés venir, avisanos con más de 24 horas para no generar cargo.${extra ? ` ${extra}` : ''} Pulso Nutrición Deportiva.`
}
