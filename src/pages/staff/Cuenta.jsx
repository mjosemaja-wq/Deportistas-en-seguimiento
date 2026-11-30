import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Icon, PageTitle, Stat } from '../../ui/components.jsx'
import { useCommand, useCopy, useDb, useNow, useUser } from '../../ui/hooks.js'
import { patientAccount } from '../../db/queries.js'
import { METHODS } from '../../db/handlers.agenda.js'
import { formatDate, formatDateTime, formatTime } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'
import { formatPhone, whatsappLink } from '../../engine/phone.js'
import { reminderText } from '../../ui/download.js'

export default function Cuenta() {
  const { patientId } = useParams()
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const acc = patientAccount(db, user, patientId, now)
  const { copied, copy } = useCopy()
  if (!acc) return <Empty title="Cuenta no disponible">No encontramos al paciente o tu rol no ve cobros.</Empty>

  const first = acc.patient.name.split(' ')[0]
  const next = acc.upcoming[0]
  const text = next
    ? reminderText(next, acc.balance > 0 ? `Tenés un saldo pendiente de ${formatARS(acc.balance)}.` : '')
    : `¡Hola ${first}! Te escribimos de Pulso Nutrición Deportiva. ${acc.balance > 0 ? `Tenés un saldo pendiente de ${formatARS(acc.balance)}. ` : ''}¿Coordinamos tu próximo control?`
  const wa = whatsappLink(acc.patient.phone, text)

  return (
    <>
      <PageTitle title={`Cuenta de ${acc.patient.name}`} sub={`${formatPhone(acc.patient.phone)} · ${acc.patient.professionalName}`}
        actions={<Button variant="secondary" to="/equipo/pacientes">← Pacientes</Button>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Cargos" value={formatARS(acc.charges)} sub="Prestaciones, ausencias y cancelaciones" />
        <Stat label="Cobros" value={formatARS(acc.payments)} sub="Sin contar anulados" />
        <Stat label="Saldo" value={acc.balance > 0 ? formatARS(acc.balance) : acc.balance < 0 ? `A favor ${formatARS(-acc.balance)}` : 'Al día'} tone={acc.balance > 0 ? 'alert' : undefined} sub="Cargos − cobros" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <h2 className="text-lg font-bold">Prestaciones sin cobrar</h2>
          {acc.pendingItems.length === 0 ? <div className="mt-3"><Empty title="Nada pendiente">Todas las prestaciones y cargos están cobrados.</Empty></div> : (
            <ul className="mt-3 space-y-3">
              {acc.pendingItems.map((it) => <PendingItem key={it.appointment.id} item={it} />)}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-bold">Recordatorio por WhatsApp</h2>
          <p className="mt-2 rounded-lg bg-niebla p-3 text-sm">{text}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => copy(text)}><Icon name="copy" className="h-4 w-4" />{copied ? 'Copiado' : 'Copiar texto'}</Button>
            {wa && <Button size="sm" href={wa} target="_blank" rel="noreferrer"><Icon name="whatsapp" className="h-4 w-4" />Compartir por WhatsApp</Button>}
          </div>
          <p className="mt-2 text-xs text-tinta/60">Se abre WhatsApp con el texto armado; lo enviás vos.</p>
          {next && <p className="mt-3 text-sm">Próximo turno: <strong>{formatDate(next.start)} {formatTime(next.start)}</strong> · {next.serviceName}{next.depositPending ? ' · falta seña' : ''}</p>}
        </Card>
      </div>

      <Card className="mt-6">
        <h2 className="text-lg font-bold">Movimientos</h2>
        {acc.movements.length === 0 ? <div className="mt-3"><Empty title="Sin movimientos">Todavía no hay cargos ni cobros.</Empty></div> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-azul/10 text-left text-xs uppercase tracking-wide text-tinta/60"><th className="py-2">Fecha</th><th>Tipo</th><th>Concepto</th><th className="text-right">Importe</th><th /></tr></thead>
              <tbody>
                {acc.movements.map((m) => (
                  <tr key={m.id} className={`border-b border-azul/5 ${m.voided ? 'text-tinta/50' : ''}`}>
                    <td className="num py-2">{formatDateTime(m.at)}</td>
                    <td>{m.kind === 'cobro' ? <Badge status={m.voided ? 'Ausente' : 'Agendada'}>{m.voided ? 'Cobro anulado' : `Recibo ${m.receiptNo}`}</Badge> : m.kind === 'cargo' ? <Badge>Cargo</Badge> : <Badge status="Descartada">Anulación</Badge>}</td>
                    <td className={m.voided ? 'line-through' : ''}>{m.concept}{m.voidReason && <span className="block text-xs no-underline">Motivo: {m.voidReason}</span>}</td>
                    <td className={`num text-right font-semibold ${m.kind === 'cobro' && !m.voided ? 'text-verde' : ''}`}>{m.kind === 'cobro' ? '−' : m.kind === 'cargo' ? '+' : ''}{formatARS(m.amount)}</td>
                    <td className="text-right">{m.kind === 'cobro' && <Link className="text-xs font-semibold text-verde underline" to={`/comprobante/${m.id}`}>Comprobante</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-tinta/60">El saldo se calcula siempre desde estos movimientos: cargos menos cobros no anulados. Nada se borra.</p>
      </Card>
    </>
  )
}

function PendingItem({ item }) {
  const cmd = useCommand()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(String(item.pending))
  const [method, setMethod] = useState('Efectivo')
  const a = item.appointment
  const err = cmd.error?.fields || {}
  return (
    <li className="rounded-xl border border-azul/10 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{a.serviceName} · <span className="num">{formatDate(a.start)} {formatTime(a.start)}</span></p>
          <p className="text-xs text-tinta/60">{a.professionalName} · {a.status}</p>
        </div>
        <p className="num font-titulo text-lg font-bold text-rojo">{formatARS(item.pending)}</p>
      </div>
      {cmd.result ? <div className="mt-2"><Alert tone="success" title={`Cobro registrado: recibo ${cmd.result.receiptNo}`}><Link className="font-semibold underline" to={`/comprobante/${cmd.result.entityId}`}>Ver comprobante para reintegro</Link></Alert></div>
        : !open ? <Button size="sm" className="mt-2" onClick={() => setOpen(true)}>Cobrar</Button> : (
          <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); cmd.run({ type: 'payment.create', data: { patientId: a.patientId, appointmentId: a.id, amount: Number(amount), method } }) }}>
            <div className="sm:col-span-3"><ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={() => cmd.reset()} /></div>
            <Field label="Monto" error={err.amount}>{(p) => <input {...p} className="input num" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />}</Field>
            <Field label="Medio" error={err.method}>{(p) => <select {...p} className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>}</Field>
            <Button type="submit" disabled={cmd.pending}>Registrar</Button>
          </form>
        )}
    </li>
  )
}
