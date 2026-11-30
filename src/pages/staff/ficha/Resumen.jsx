import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field } from '../../../ui/components.jsx'
import { useCommand } from '../../../ui/hooks.js'
import { SEASONS, LEVELS } from '../../../engine/catalog.js'
import { formatDate, formatTime } from '../../../engine/clock.js'
import { formatPhone } from '../../../engine/phone.js'

const TYPE_LABEL = { turno: 'Turno', medicion: 'Medición', plan: 'Plan', historia: 'Historia', seguimiento: 'Online' }

export default function Resumen({ chart }) {
  const p = chart.patient
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-4">
        <DatosCard p={p} canWrite={chart.canWrite} />
        <SeasonCard p={p} canWrite={chart.canWrite} currentPlan={chart.currentPlan} />
        {chart.canAssign && <AssignCard p={p} professionals={chart.professionals} />}
      </div>
      <Card>
        <h2 className="text-lg font-bold">Línea de tiempo</h2>
        {chart.timeline.length === 0 ? <div className="mt-3"><Empty title="Sin actividad">Todavía no hay prestaciones registradas.</Empty></div> : (
          <ol className="mt-3 space-y-3 border-l-2 border-azul/10 pl-4">
            {chart.timeline.slice(0, 40).map((t, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white bg-verde" aria-hidden="true" />
                <p className="num text-xs text-tinta/60">{formatDate(t.at)} {formatTime(t.at)} · {TYPE_LABEL[t.type]}</p>
                <p className="text-sm font-semibold">{t.title} {t.status && ['Ausente', 'Cancelado', 'corregida', 'A revisar', 'Histórico'].includes(t.status) && <Badge status={t.status === 'corregida' ? 'Descartada' : t.status} className="ml-1">{t.status}</Badge>}</p>
                {t.detail && <p className="text-xs text-tinta/70">{t.detail}</p>}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

function DatosCard({ p, canWrite }) {
  const cmd = useCommand()
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ phone: p.phone || '', sport: p.sport || '', level: p.level || '', objective: p.objective || '', city: p.city || '', birthYear: p.birthYear || '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const err = cmd.error?.fields || {}
  const rows = [['Celular', formatPhone(p.phone)], ['Deporte', p.sport], ['Nivel', p.level ? LEVELS[p.level] : '—'], ['Objetivo', p.objective], ['Ciudad', p.city || '—'], ['Año de nacimiento', p.birthYear || '—'], ['Modalidad', p.onlineOnly ? 'Solo online' : 'Presencial u online']]
  return (
    <Card>
      <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-bold">Datos</h2>{canWrite && !edit && <Button size="sm" variant="secondary" onClick={() => setEdit(true)}>Editar</Button>}</div>
      {!edit ? (
        <dl className="mt-2 divide-y divide-azul/10 text-sm">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[40%_1fr] py-1.5"><dt className="text-tinta/60">{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
      ) : (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'patient.update', entityId: p.id, expectedRev: p.rev, data: f })) setEdit(false) }}>
          <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={() => { cmd.reset(); setEdit(false) }} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Celular" error={err.phone}>{(a) => <input {...a} className="input" value={f.phone} onChange={set('phone')} />}</Field>
            <Field label="Deporte" error={err.sport}>{(a) => <input {...a} className="input" value={f.sport} onChange={set('sport')} />}</Field>
            <Field label="Nivel">{(a) => <select {...a} className="input" value={f.level} onChange={set('level')}><option value="">Sin definir</option>{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
            <Field label="Año de nacimiento" error={err.birthYear}>{(a) => <input {...a} className="input" inputMode="numeric" value={f.birthYear} onChange={set('birthYear')} />}</Field>
          </div>
          <Field label="Objetivo">{(a) => <input {...a} className="input" value={f.objective} onChange={set('objective')} />}</Field>
          <Field label="Ciudad">{(a) => <input {...a} className="input" value={f.city} onChange={set('city')} />}</Field>
          <div className="flex gap-2"><Button type="submit" size="sm" disabled={cmd.pending}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Cancelar</Button></div>
        </form>
      )}
    </Card>
  )
}

function SeasonCard({ p, canWrite, currentPlan }) {
  const cmd = useCommand()
  const [season, setSeason] = useState(p.season || '')
  const [confirm, setConfirm] = useState(false)
  const changed = (season || null) !== (p.season || null)
  return (
    <Card>
      <h2 className="text-lg font-bold">Período de temporada</h2>
      <p className="mt-1 text-sm text-tinta/70">Actual: <strong>{p.season ? SEASONS[p.season] : 'Sin período'}</strong></p>
      {canWrite && (
        <div className="mt-3 space-y-2">
          <ErrorBox error={cmd.error} onRefresh={() => { cmd.reset(); setSeason(p.season || '') }} />
          <Field label="Cambiar a">{(a) => (
            <select {...a} className="input" value={season} onChange={(e) => { setSeason(e.target.value); setConfirm(false) }}>
              <option value="">Sin período</option>
              {Object.entries(SEASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}</Field>
          {changed && !confirm && <Button size="sm" onClick={() => setConfirm(true)}>Cambiar período</Button>}
          {changed && confirm && (
            <Alert tone="warning" title="¿Confirmás el cambio?" action={<div className="flex gap-2">
              <Button size="sm" onClick={() => { if (cmd.run({ type: 'patient.set_season', entityId: p.id, expectedRev: p.rev, data: { season: season || null } })) setConfirm(false) }}>Sí, cambiar</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Volver</Button></div>}>
              {currentPlan?.status === 'Publicado' ? `El plan vigente (versión ${currentPlan.version}) quedará «A revisar». El paciente lo sigue viendo hasta que publiques uno nuevo.` : 'No hay un plan publicado que marcar.'}
            </Alert>
          )}
        </div>
      )}
    </Card>
  )
}

function AssignCard({ p, professionals }) {
  const cmd = useCommand()
  const [pro, setPro] = useState(p.professionalId || '')
  const [reason, setReason] = useState('')
  return (
    <Card>
      <h2 className="text-lg font-bold">Profesional asignado</h2>
      <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); cmd.run({ type: 'patient.assign', entityId: p.id, expectedRev: p.rev, data: { professionalId: pro, reason } }) }}>
        <ErrorBox error={cmd.error} onRefresh={() => cmd.reset()} />
        {cmd.result && <Alert tone="success">Asignación actualizada.</Alert>}
        <Field label="Profesional">{(a) => <select {...a} className="input" value={pro} onChange={(e) => setPro(e.target.value)}>{professionals.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <Field label="Motivo (opcional)">{(a) => <input {...a} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" size="sm" disabled={pro === p.professionalId || cmd.pending}>Reasignar</Button>
        <p className="text-xs text-tinta/60">Solo dirección. El profesional anterior deja de ver la ficha salvo interconsulta.</p>
      </form>
    </Card>
  )
}
