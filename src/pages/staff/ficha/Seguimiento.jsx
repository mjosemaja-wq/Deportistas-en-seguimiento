import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field } from '../../../ui/components.jsx'
import { useCommand, useNow } from '../../../ui/hooks.js'
import { formatDate, formatDateTime } from '../../../engine/clock.js'
import { downloadPlan } from '../../../ui/download.js'

const KIND = { videollamada: 'Videollamada', plan_enviado: 'Plan enviado por descarga', nota: 'Nota de seguimiento remoto' }

export default function Seguimiento({ chart }) {
  const online = chart.appointments.filter((a) => a.modality === 'online')
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      {chart.canWrite ? <FollowupForm chart={chart} online={online} /> : <Alert tone="info">Solo lectura por interconsulta.</Alert>}
      <Card>
        <h2 className="text-lg font-bold">Registro de seguimiento online</h2>
        <p className="text-xs text-tinta/60">El paciente ve estos registros en su portal. Las notas internas van en la historia.</p>
        {chart.followups.length === 0 ? <div className="mt-3"><Empty title="Sin registros">Registrá la videollamada, el envío del plan o una nota remota.</Empty></div> : (
          <ul className="mt-3 space-y-2">
            {chart.followups.map((f) => (
              <li key={f.id} className="rounded-xl border border-azul/10 p-3 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-semibold">{formatDate(f.date)} <Badge>{KIND[f.kind]}</Badge></p>
                {f.text && <p className="mt-1">{f.text}</p>}
                {f.link && <p className="mt-1 break-all text-xs">Enlace: <a className="text-verde underline" href={f.link} target="_blank" rel="noreferrer">{f.link}</a></p>}
                <p className="mt-1 text-xs text-tinta/60">{f.authorName} · {formatDateTime(f.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function FollowupForm({ chart, online }) {
  const cmd = useCommand()
  const now = useNow()
  const [kind, setKind] = useState('videollamada')
  const [date, setDate] = useState(new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 10))
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [appointmentId, setAppointmentId] = useState('')
  const err = cmd.error?.fields || {}
  const plan = chart.currentPlan
  function submit(e) {
    e.preventDefault()
    if (kind === 'plan_enviado' && plan) downloadPlan(plan, chart.patient.name)
    if (cmd.run({ type: 'followup.add', data: { patientId: chart.patient.id, kind, date: new Date(`${date}T12:00:00`).toISOString(), link, text, appointmentId: appointmentId || null, planId: kind === 'plan_enviado' ? plan?.id : null } })) {
      setText(''); setLink('')
    }
  }
  return (
    <Card>
      <h2 className="text-lg font-bold">Nuevo registro</h2>
      <form className="mt-3 space-y-3" onSubmit={submit} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
        {cmd.result && <Alert tone="success">Registro guardado.</Alert>}
        <div role="group" aria-label="Tipo de registro" className="grid grid-cols-3 gap-2">
          {Object.entries(KIND).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); cmd.reset() }}
              className={`rounded-xl border px-2 py-2 text-xs font-semibold ${kind === k ? 'border-verde bg-verde-50 text-verde-800' : 'border-azul/15 bg-white'}`}>{l}</button>
          ))}
        </div>
        <Field label="Fecha" error={err.date}>{(a) => <input {...a} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {kind === 'videollamada' && (
          <>
            <Field label="Turno online (opcional)">{(a) => <select {...a} className="input" value={appointmentId} onChange={(e) => { setAppointmentId(e.target.value); const ap = online.find((x) => x.id === e.target.value); if (ap?.videoLink) setLink(ap.videoLink) }}><option value="">Sin turno vinculado</option>{online.map((x) => <option key={x.id} value={x.id}>{formatDate(x.start)} · {x.serviceName}</option>)}</select>}</Field>
            <Field label="Enlace de la videollamada" error={err.link} hint="Pegalo a mano: el sistema no crea videollamadas.">{(a) => <input {...a} className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />}</Field>
          </>
        )}
        {kind === 'plan_enviado' && <Alert tone="info">{plan ? `Se descarga el plan vigente (versión ${plan.version}) para que lo compartas y queda registrado el envío.` : 'No hay plan vigente para enviar.'}</Alert>}
        <Field label={kind === 'nota' ? 'Nota de seguimiento' : 'Comentario (opcional)'} error={err.text}>{(a) => <textarea {...a} className="input min-h-20" value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        <Button type="submit" disabled={cmd.pending || (kind === 'plan_enviado' && !plan)}>{kind === 'plan_enviado' ? 'Descargar y registrar envío' : 'Guardar registro'}</Button>
      </form>
    </Card>
  )
}
