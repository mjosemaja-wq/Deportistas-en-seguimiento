import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, Empty, ErrorBox, Field, PageTitle, Stat } from '../../ui/components.jsx'
import { useCommand, useDb, useNow, useUser } from '../../ui/hooks.js'
import { listPayments, listPatients } from '../../db/queries.js'
import { addDays, formatDateTime, startOfDay } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'

const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const fromInput = (s) => startOfDay(new Date(`${s}T12:00:00`).getTime())

export default function Cobros() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const first = new Date(now); first.setDate(1)
  const [from, setFrom] = useState(toInput(startOfDay(first.getTime())))
  const [to, setTo] = useState(toInput(startOfDay(now)))
  const [q, setQ] = useState('')
  const [patient, setPatient] = useState('')
  const rows = listPayments(db, user, { from: fromInput(from), to: addDays(fromInput(to), 1) })
    .filter((m) => !q || `${m.receiptNo} ${m.patientName} ${m.concept}`.toLowerCase().includes(q.toLowerCase()))
  const valid = rows.filter((m) => !m.voided)
  const total = valid.reduce((s, m) => s + m.amount, 0)
  const patients = listPatients(db, user, now)

  return (
    <>
      <PageTitle title="Cobros" sub="Cada cobro tiene recibo correlativo y comprobante para reintegro. Las anulaciones no borran: dejan el cobro visible como anulado." />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Cobrado en el período" value={formatARS(total)} sub={`${valid.length} recibos válidos`} />
        <Stat label="Anulados" value={rows.length - valid.length} sub="Visibles, no suman" />
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Registrar un cobro</p>
          <div className="mt-2 flex gap-2">
            <label className="flex-1"><span className="sr-only">Paciente</span>
              <select className="input py-2" value={patient} onChange={(e) => setPatient(e.target.value)}>
                <option value="">Elegí paciente</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.name}{p.balance > 0 ? ` · debe ${formatARS(p.balance)}` : ''}</option>)}
              </select>
            </label>
            <Button to={patient ? `/equipo/cuenta/${patient}` : undefined} disabled={!patient} variant={patient ? 'primary' : 'secondary'}>Ir</Button>
          </div>
        </Card>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-[auto_auto_1fr]">
        <Field label="Desde">{(p) => <input {...p} type="date" className="input" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />}</Field>
        <Field label="Hasta">{(p) => <input {...p} type="date" className="input" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />}</Field>
        <Field label="Buscar">{(p) => <input {...p} type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Recibo, paciente o concepto" />}</Field>
      </div>
      {rows.length === 0 ? <Empty title="Sin cobros en el período">Cambiá las fechas o registrá un cobro desde la cuenta del paciente.</Empty> : (
        <Card className="p-0 sm:p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-azul/10 text-left text-xs uppercase tracking-wide text-tinta/60"><th className="px-4 py-3">Recibo</th><th>Fecha</th><th>Paciente</th><th>Concepto</th><th>Medio</th><th className="text-right">Importe</th><th className="px-4 text-right">Acciones</th></tr></thead>
              <tbody>{rows.map((m) => <PaymentRow key={m.id} m={m} />)}</tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}

function PaymentRow({ m }) {
  const cmd = useCommand()
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  return (
    <>
      <tr className={`border-b border-azul/5 ${m.voided ? 'bg-rojo-50/40 text-tinta/50' : ''}`}>
        <td className="num px-4 py-2.5 font-semibold">{m.receiptNo}</td>
        <td className="num">{formatDateTime(m.at)}</td>
        <td><Link className="hover:underline" to={`/equipo/cuenta/${m.patientId}`}>{m.patientName}</Link></td>
        <td className={m.voided ? 'line-through' : ''}>{m.concept}</td>
        <td>{m.method}</td>
        <td className="num text-right font-semibold">{formatARS(m.amount)}</td>
        <td className="px-4 text-right">
          <div className="flex justify-end gap-2">
            {m.voided ? <Badge status="Ausente">Anulado</Badge> : <button type="button" className="text-xs font-semibold text-rojo underline" onClick={() => setVoiding(!voiding)}>Anular</button>}
            <Link className="text-xs font-semibold text-verde underline" to={`/comprobante/${m.id}`}>Comprobante</Link>
          </div>
        </td>
      </tr>
      {voiding && !m.voided && (
        <tr className="border-b border-azul/5 bg-rojo-50">
          <td colSpan={7} className="px-4 py-3">
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'payment.void', entityId: m.id, data: { reason } })) setVoiding(false) }}>
              <div className="min-w-60 flex-1">
                <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} />
                <Field label={`Motivo para anular el recibo ${m.receiptNo}`} error={cmd.error?.fields?.reason}>{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: se cargó en otro paciente" />}</Field>
              </div>
              <Button type="submit" variant="danger" disabled={cmd.pending}>Sí, anular</Button>
              <Button variant="ghost" onClick={() => setVoiding(false)}>Volver</Button>
            </form>
            <p className="mt-1 text-xs text-tinta/70">El cobro queda visible como anulado, se agrega un movimiento de anulación vinculado y el saldo del paciente se corrige.</p>
          </td>
        </tr>
      )}
    </>
  )
}
