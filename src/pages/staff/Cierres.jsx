import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, PageTitle } from '../../ui/components.jsx'
import { useCommand, useDb, useNow, useUser } from '../../ui/hooks.js'
import { closuresView, proposalsView } from '../../db/reports.js'
import { addDays, formatDate, formatDateTime, startOfDay } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'

const TYPE = { 'closure.adjust': 'Ajuste de cierre', 'price.change': 'Cambio de precio', 'patient.reassign': 'Reasignación de paciente' }
const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10)

export default function Cierres() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const closures = closuresView(db, user) || []
  const proposals = proposalsView(db, user) || []
  return (
    <>
      <PageTitle title="Cierres y propuestas" sub="Un cierre no se edita ni se borra: una diferencia se corrige con un ajuste vinculado que aprueba dirección." />
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <NewClosure now={now} />
          <Card>
            <h2 className="text-lg font-bold">Cierres de caja</h2>
            {closures.length === 0 ? <div className="mt-3"><Empty title="Sin cierres" /></div> : (
              <ul className="mt-3 space-y-3">{closures.map((c) => <ClosureRow key={c.id} c={c} />)}</ul>
            )}
          </Card>
        </div>
        <Card>
          <h2 className="text-lg font-bold">Propuestas</h2>
          <p className="text-xs text-tinta/60">Cada propuesta indica registro y revisión de partida, cambios, motivo, quién la creó y quién decidió. Decide dirección, y nunca quien la propuso.</p>
          {proposals.length === 0 ? <div className="mt-3"><Empty title="Sin propuestas" /></div> : (
            <ul className="mt-3 space-y-3">{proposals.map((p) => <ProposalRow key={p.id} p={p} canDecide={user.role === 'direccion' && p.createdBy !== user.id} />)}</ul>
          )}
        </Card>
      </div>
    </>
  )
}

function NewClosure({ now }) {
  const cmd = useCommand()
  const [date, setDate] = useState(toInput(addDays(startOfDay(now), -1)))
  return (
    <Card>
      <h2 className="text-lg font-bold">Cerrar caja de un día</h2>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); cmd.run({ type: 'closure.create', data: { date: new Date(`${date}T12:00:00`).toISOString() } }) }}>
        <Field label="Día" error={cmd.error?.fields?.date}>{(a) => <input {...a} type="date" className="input" max={toInput(now)} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Button type="submit" disabled={cmd.pending}>Cerrar día</Button>
      </form>
      <div className="mt-2">
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
        {cmd.result && <Alert tone="success">Cierre registrado: {cmd.result.count} cobros por {formatARS(cmd.result.total)}.</Alert>}
      </div>
    </Card>
  )
}

function ClosureRow({ c }) {
  const cmd = useCommand()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [concept, setConcept] = useState('')
  const [reason, setReason] = useState('')
  const err = cmd.error?.fields || {}
  return (
    <li className="rounded-xl border border-azul/10 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{formatDate(c.date)} · {c.count} cobros</p>
          <p className="text-xs text-tinta/60">Cerró {c.closedByName} el {formatDateTime(c.closedAt)} · revisión {c.rev}</p>
        </div>
        <p className="num font-titulo text-xl font-bold text-azul">{formatARS(c.total)}</p>
      </div>
      {c.adjustments.length > 0 && (
        <ul className="mt-2 space-y-1">{c.adjustments.map((a) => <li key={a.id} className="flex justify-between rounded-lg bg-niebla px-2 py-1 text-xs"><span>Ajuste vinculado: {a.concept}</span><span className="num font-semibold">{a.amount > 0 ? '+' : ''}{formatARS(a.amount)}</span></li>)}</ul>
      )}
      <dl className="mt-2 grid grid-cols-2 gap-1 text-xs">
        <dt className="text-tinta/60">Cierre + ajustes</dt><dd className="num text-right font-semibold">{formatARS(c.reconciledTotal)}</dd>
        <dt className="text-tinta/60">Cobros válidos hoy de ese día</dt><dd className="num text-right">{formatARS(c.currentCobros)}</dd>
      </dl>
      {c.differenceVsCurrent !== 0 && <p className="mt-1 text-xs font-semibold text-rojo">Diferencia contra los cobros actuales: {formatARS(c.differenceVsCurrent)} (cobros anulados o registrados después del cierre). Se muestra, no se oculta.</p>}
      {!open ? <button type="button" className="mt-2 text-xs font-semibold text-azul underline" onClick={() => setOpen(true)}>Proponer ajuste</button> : (
        <form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'proposal.create', data: { type: 'closure.adjust', entityId: c.id, amount: Number(amount), concept, reason } })) setOpen(false) }} noValidate>
          <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
          <Field label="Importe (negativo si falta)" error={err.amount}>{(a) => <input {...a} className="input num" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d-]/g, ''))} placeholder="-2000" />}</Field>
          <Field label="Concepto">{(a) => <input {...a} className="input" value={concept} onChange={(e) => setConcept(e.target.value)} />}</Field>
          <Field label="Motivo" error={err.reason} className="sm:col-span-2">{(a) => <input {...a} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex gap-2"><Button type="submit" size="sm">Enviar propuesta</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button></div>
        </form>
      )}
    </li>
  )
}

function changesText(p) {
  if (p.type === 'closure.adjust') return `${p.changes.amount > 0 ? '+' : ''}${formatARS(p.changes.amount)} · ${p.changes.concept}`
  if (p.type === 'price.change') return `${p.changes.amount.from ? formatARS(p.changes.amount.from) : '—'} → ${formatARS(p.changes.amount.to)} desde ${formatDate(p.changes.validFrom)}`
  if (p.type === 'patient.reassign') return p.changesLabel
  return JSON.stringify(p.changes)
}

function ProposalRow({ p, canDecide }) {
  const cmd = useCommand()
  const [note, setNote] = useState('')
  const [mode, setMode] = useState(null)
  return (
    <li className="rounded-xl border border-azul/10 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{TYPE[p.type]}{p.targetName ? `: ${p.targetName}` : ''}</p>
        <Badge status={p.status === 'aprobada' ? 'Agendada' : p.status === 'rechazada' ? 'Descartada' : 'Contactada'}>{p.status}</Badge>
      </div>
      <p className="mt-1">{changesText(p)}</p>
      <p className="text-xs text-tinta/60">Registro {p.baseRecordId || p.entityId} · revisión de partida {p.baseRev} · Motivo: {p.reason}</p>
      <p className="text-xs text-tinta/60">Creó {p.createdByName} el {formatDateTime(p.createdAt)}{p.decidedByName ? ` · Decidió ${p.decidedByName} el ${formatDateTime(p.decidedAt)}` : ''}{p.decisionNote ? ` · «${p.decisionNote}»` : ''}</p>
      {p.status === 'pendiente' && canDecide && (
        <div className="mt-2 space-y-2">
          <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
          {!mode ? (
            <div className="flex gap-2"><Button size="sm" onClick={() => setMode('aprobar')}>Aprobar</Button><Button size="sm" variant="danger" onClick={() => setMode('rechazar')}>Rechazar</Button></div>
          ) : (
            <form className="space-y-2 rounded-lg bg-niebla p-2" onSubmit={(e) => { e.preventDefault(); cmd.run({ type: 'proposal.decide', entityId: p.id, data: { decision: mode, note } }) }}>
              <Field label={mode === 'aprobar' ? 'Nota (opcional)' : 'Motivo del rechazo'} error={cmd.error?.fields?.note}>{(a) => <input {...a} className="input" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
              <p className="text-xs text-tinta/70">{mode === 'aprobar' ? 'Se aplica el cambio en la misma operación. Si el registro cambió desde la propuesta, se rechaza sin cambios.' : 'La propuesta queda rechazada y visible.'}</p>
              <div className="flex gap-2"><Button type="submit" size="sm" variant={mode === 'aprobar' ? 'primary' : 'danger'}>Sí, {mode}</Button><Button size="sm" variant="ghost" onClick={() => setMode(null)}>Volver</Button></div>
            </form>
          )}
        </div>
      )}
      {p.status === 'pendiente' && !canDecide && <p className="mt-1 text-xs text-tinta/60">Pendiente de decisión de dirección{p.createdBy ? ' (distinta de quien la creó)' : ''}.</p>}
    </li>
  )
}
