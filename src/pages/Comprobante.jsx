import { Link, useParams } from 'react-router-dom'
import { Button, Empty, Icon, Logo } from '../ui/components.jsx'
import { useDb, useUser } from '../ui/hooks.js'
import { receipt } from '../db/queries.js'
import { formatDateTime, formatDateLong, formatTime } from '../engine/clock.js'
import { formatARS } from '../engine/money.js'
import { formatPhone } from '../engine/phone.js'
import { downloadFile } from '../ui/download.js'
import { homeFor } from '../db/auth.js'

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** Mismo contenido que la pantalla, como HTML autónomo para guardar o adjuntar al pedido de reintegro. */
function receiptHtml(r) {
  const rows = [
    ['Recibo interno', `N.º ${r.receiptNo}`], ['Fecha de cobro', formatDateTime(r.at)], ['Paciente', r.patientName],
    ['Prestación', r.serviceName], ['Fecha de la prestación', `${formatDateLong(r.serviceDate)} ${formatTime(r.serviceDate)}`],
    ['Modalidad', r.modality === 'online' ? 'Online' : 'Presencial'], ['Profesional', `${r.professionalName} (${r.professionalTitle})`],
    ['Concepto', r.concept], ['Medio de pago', r.method], ['Importe', formatARS(r.amount)],
  ]
  return `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><title>Comprobante ${r.receiptNo}</title>
<style>body{font-family:system-ui,sans-serif;color:#1C2B36;max-width:640px;margin:32px auto;padding:0 16px}h1{color:#13315C;font-size:20px}
table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #E4EDF2;vertical-align:top}td:first-child{color:#5b6b78;width:42%}
.void{color:#C0392B;font-weight:700;border:2px solid #C0392B;padding:8px;margin:12px 0}.foot{font-size:12px;color:#5b6b78;margin-top:16px}</style></head><body>
<h1>${escapeHtml(r.business)} · Comprobante para reintegro</h1>
${r.voided ? `<p class="void">ANULADO el ${escapeHtml(formatDateTime(r.voidedAt))}. Motivo: ${escapeHtml(r.voidReason)}</p>` : ''}
<table>${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join('')}</table>
<p class="foot">El consultorio no tiene convenios con prepagas ni obras sociales. Presentá este comprobante para solicitar el reintegro.<br>
Documento de demostración con datos de ejemplo.</p></body></html>`
}

export default function Comprobante() {
  const { id } = useParams()
  const db = useDb()
  const user = useUser()
  const r = user ? receipt(db, user, id) : null
  if (!r) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <Empty title="Comprobante no disponible">Ingresá con la cuenta del paciente o de recepción para verlo.</Empty>
        <div className="mt-4 text-center"><Button to={user ? homeFor(user.role) : '/ingresar'} variant="secondary">Volver</Button></div>
      </div>
    )
  }
  const rows = [
    ['Recibo interno', `N.º ${r.receiptNo}`],
    ['Fecha de cobro', formatDateTime(r.at)],
    ['Paciente', r.patientName],
    ['Celular', formatPhone(r.patientPhone)],
    ['Prestación', r.serviceName],
    ['Fecha de la prestación', `${formatDateLong(r.serviceDate)} ${formatTime(r.serviceDate)}`],
    ['Modalidad', r.modality === 'online' ? 'Online' : 'Presencial'],
    ['Profesional', `${r.professionalName}`],
    ['Especialidad', r.professionalTitle],
    ['Concepto', r.concept],
    ['Medio de pago', r.method],
  ]
  return (
    <div className="min-h-screen bg-niebla px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" size="sm" to={user.role === 'paciente' ? '/portal' : `/equipo/cuenta/${r.patientId}`}>← Volver</Button>
          <Button size="sm" onClick={() => window.print()}><Icon name="receipt" className="h-4 w-4" />Imprimir o guardar PDF</Button>
          <Button size="sm" variant="secondary" onClick={() => downloadFile(`comprobante-${r.receiptNo}.html`, receiptHtml(r), 'text/html;charset=utf-8')}>Descargar</Button>
        </div>
        <article className="card relative overflow-hidden p-6 print:border-0 print:shadow-none">
          {r.voided && <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true"><span className="-rotate-12 rounded-xl border-4 border-rojo px-6 py-2 font-titulo text-5xl font-extrabold text-rojo/30">ANULADO</span></div>}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-azul/10 pb-4">
            <Logo />
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Comprobante para reintegro</p>
              <p className="num font-titulo text-2xl font-bold text-azul">N.º {r.receiptNo}</p>
            </div>
          </div>
          {r.voided && <p role="alert" className="mt-4 rounded-xl border border-rojo/30 bg-rojo-50 p-3 text-sm font-semibold text-rojo-700">Anulado el {formatDateTime(r.voidedAt)}. Motivo: {r.voidReason}</p>}
          <dl className="mt-4 divide-y divide-azul/10 text-sm">
            {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[42%_1fr] gap-2 py-2"><dt className="text-tinta/60">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
          <div className="mt-4 flex items-end justify-between rounded-xl bg-niebla p-4">
            <span className="text-sm font-semibold">Importe</span>
            <span className="num font-titulo text-3xl font-bold text-azul">{formatARS(r.amount)}</span>
          </div>
          <p className="mt-4 text-xs text-tinta/60">El consultorio no tiene convenios con prepagas ni obras sociales. Presentá este comprobante para pedir el reintegro. Registró: {r.actorName}. Documento de demostración con datos de ejemplo.</p>
        </article>
        <p className="mt-4 text-center text-xs text-tinta/60 print:hidden"><Link to="/" className="underline">Pulso Nutrición Deportiva</Link></p>
      </div>
    </div>
  )
}
