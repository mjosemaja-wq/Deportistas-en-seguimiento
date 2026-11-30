import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field } from '../../../ui/components.jsx'
import { useCommand } from '../../../ui/hooks.js'
import { CONFIG } from '../../../engine/catalog.js'
import { formatDateTime } from '../../../engine/clock.js'

export default function Interconsultas({ chart }) {
  const candidates = chart.professionals.filter((p) => p.id !== chart.patient.professionalId)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {chart.canWrite ? <ShareForm chart={chart} candidates={candidates} /> : <Alert tone="info">Solo quien tiene la ficha asignada (o dirección) puede compartirla.</Alert>}
      <Card>
        <h2 className="text-lg font-bold">Interconsultas de esta ficha</h2>
        <p className="text-xs text-tinta/60">Dan lectura durante {CONFIG.shareDays} días. Cada apertura queda en el registro de accesos que ve dirección.</p>
        {chart.shares.length === 0 ? <div className="mt-3"><Empty title="Sin interconsultas" /></div> : (
          <ul className="mt-3 space-y-2">{chart.shares.map((s) => <ShareRow key={s.id} s={s} canWrite={chart.canWrite} />)}</ul>
        )}
      </Card>
    </div>
  )
}

function ShareForm({ chart, candidates }) {
  const cmd = useCommand()
  const [to, setTo] = useState(candidates[0]?.id || '')
  const [reason, setReason] = useState('')
  const err = cmd.error?.fields || {}
  return (
    <Card>
      <h2 className="text-lg font-bold">Compartir por interconsulta</h2>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'share.create', data: { patientId: chart.patient.id, toProfessionalId: to, reason } })) setReason('') }} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
        {cmd.result && <Alert tone="success">Compartida hasta el {formatDateTime(cmd.result.expiresAt)}.</Alert>}
        <Field label="Profesional" error={err.toProfessionalId}>{(a) => <select {...a} className="input" value={to} onChange={(e) => setTo(e.target.value)}>{candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</Field>
        <Field label="Motivo" error={err.reason}>{(a) => <input {...a} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: opinión de la dirección médica" />}</Field>
        <Button type="submit" disabled={cmd.pending || !to}>Compartir {CONFIG.shareDays} días</Button>
      </form>
    </Card>
  )
}

function ShareRow({ s, canWrite }) {
  const cmd = useCommand()
  const [confirm, setConfirm] = useState(false)
  return (
    <li className="rounded-xl border border-azul/10 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{s.toName}</p>
          <p className="text-xs text-tinta/60">{s.reason}</p>
          <p className="text-xs text-tinta/60">Desde {formatDateTime(s.createdAt)} hasta {formatDateTime(s.expiresAt)}{s.revokedAt ? ` · revocada ${formatDateTime(s.revokedAt)}` : ''}</p>
        </div>
        <Badge status={s.active ? 'Agendada' : 'Descartada'}>{s.active ? 'Vigente' : s.revokedAt ? 'Revocada' : 'Vencida'}</Badge>
      </div>
      {s.active && canWrite && (
        <div className="mt-2">
          <ErrorBox error={cmd.error} />
          {!confirm ? <button type="button" className="text-xs font-semibold text-rojo underline" onClick={() => setConfirm(true)}>Revocar</button> : (
            <div className="flex items-center gap-2 text-xs">
              <span>¿Quitar el acceso ahora?</span>
              <Button size="sm" variant="danger" onClick={() => cmd.run({ type: 'share.revoke', entityId: s.id })}>Sí, revocar</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Volver</Button>
            </div>
          )}
        </div>
      )}
    </li>
  )
}
