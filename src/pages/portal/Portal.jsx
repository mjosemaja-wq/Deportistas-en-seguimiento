import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Icon } from '../../ui/components.jsx'
import { useCommand, useDb, useNow, useUser } from '../../ui/hooks.js'
import { portalSummary, portalClinical } from '../../db/queries.js'
import { EvolutionChart, Delta } from '../../ui/charts.jsx'
import { PlanView } from '../staff/ficha/Planes.jsx'
import { downloadPlan } from '../../ui/download.js'
import { SEASONS } from '../../engine/catalog.js'
import { formatARS } from '../../engine/money.js'
import { formatDate, formatDuration, toMs } from '../../engine/clock.js'
import { downloadAppointmentIcs } from '../../ui/download.js'


const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
const hour = (d) => {
  const t = new Date(d)
  return t.getMinutes() === 0 ? `${t.getHours()}` : `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`
}

export default function Portal() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const s = portalSummary(db, user, now)
  if (!s) return <Empty title="Tu ficha se está preparando">Recepción te va a asignar un profesional y tu primera consulta.</Empty>
  const first = s.patient.name.split(' ')[0]
  const next = s.next
  const isFirst = next?.serviceKind === 'primera'

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Hola, {first}</h1>
        <p className="text-sm text-tinta/75">{[s.patient.sport, s.patient.season && SEASONS[s.patient.season]].filter(Boolean).join(' · ') || 'Bienvenido a tu espacio'}</p>
      </div>

      <Card className="border-verde/30">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-verde"><Icon name="calendar" className="h-4 w-4" /> Próximo turno</p>
        {next ? (
          <>
            <p className="mt-2 font-titulo text-xl font-bold text-azul">
              Tu {isFirst ? 'primera consulta' : 'próximo control'} es el {weekday.format(new Date(next.start))} a las {hour(next.start)}
            </p>
            <p className="mt-1 text-sm text-tinta/75">{next.serviceName} con {next.professionalName} · {next.modality === 'online' ? 'Online' : next.roomName}</p>
            {next.modality === 'online' && next.videoLink && <p className="mt-2 text-sm">Enlace de la videollamada: <a className="font-semibold text-verde underline" href={next.videoLink} target="_blank" rel="noreferrer">abrir</a></p>}
            {next.prep && <div className="mt-3"><Alert tone="info" title="Cómo prepararte">{next.prep}</Alert></div>}
            {next.depositPending && (
              <div className="mt-3">
                <Alert tone="warning" title="Falta la seña para confirmar">
                  Para confirmar este turno necesitamos una seña de {formatARS(next.depositAmount)}. Podés abonarla en recepción o por transferencia y avisarnos.
                </Alert>
              </div>
            )}
          </>
        ) : <p className="mt-2 text-sm text-tinta/75">No tenés turnos reservados. Escribinos para coordinar tu próximo control.</p>}
      </Card>

      {s.upcoming.length > 0 && (
        <Card>
          <h2 className="text-lg font-bold">Tus turnos</h2>
          <ul className="mt-3 space-y-3">{s.upcoming.map((a) => <UpcomingItem key={a.id} a={a} now={now} />)}</ul>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Saldo</p>
          <p className={`num mt-1 font-titulo text-3xl font-bold ${s.balance > 0 ? 'text-rojo' : 'text-verde'}`}>{s.balance > 0 ? formatARS(s.balance) : s.balance < 0 ? `A favor ${formatARS(-s.balance)}` : 'Al día'}</p>
          <p className="mt-1 text-sm text-tinta/70">{s.balance > 0 ? 'Podés abonarlo en tu próxima visita.' : 'No tenés pagos pendientes.'}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Tu profesional</p>
          <p className="mt-1 font-titulo text-lg font-bold text-azul">{s.professionalName}</p>
          <p className="mt-1 text-sm text-tinta/70">{s.patient.objective}</p>
        </Card>
      </div>

      <Card>
        <h2 className="text-lg font-bold">Comprobantes para reintegro</h2>
        <p className="text-sm text-tinta/70">Sin convenios: presentalos en tu prepaga u obra social.</p>
        {s.receipts.length === 0 ? <div className="mt-3"><Empty title="Todavía no hay comprobantes">Aparecen acá cuando registramos un cobro.</Empty></div> : (
          <ul className="mt-3 divide-y divide-azul/10">
            {s.receipts.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Recibo {m.receiptNo} {m.voided && <Badge status="Ausente" className="ml-1">Anulado</Badge>}</p>
                  <p className="truncate text-xs text-tinta/60">{formatDate(m.at)} · {m.concept}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className={`num text-sm font-semibold ${m.voided ? 'text-tinta/40 line-through' : ''}`}>{formatARS(m.amount)}</span>
                  <Link to={`/comprobante/${m.id}`} className="text-sm font-semibold text-verde underline">Ver</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <MiSeguimiento />
    </div>
  )
}

const KIND = { videollamada: 'Videollamada', plan_enviado: 'Te enviamos el plan', nota: 'Seguimiento' }

/** Plan vigente, evolución de mediciones y seguimiento remoto. Solo lo publicado: nunca notas internas. */
function MiSeguimiento() {
  const db = useDb()
  const user = useUser()
  const c = portalClinical(db, user)
  if (!c) return null
  const last = c.series[c.series.length - 1]
  const pts = (f) => c.series.map((m) => ({ x: toMs(m.takenAt), y: f(m) }))
  return (
    <>
      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-verde">Tu plan</p>
        {c.plan ? (
          <>
            <h2 className="mt-1 text-lg font-bold">{c.plan.title}</h2>
            <p className="text-xs text-tinta/60">Versión {c.plan.version} · {c.plan.professionalName}</p>
            {c.plan.status === 'A revisar' && <div className="mt-3"><Alert tone="info" title="Tu plan se está actualizando">Cambiaste de etapa y tu profesional está preparando la nueva versión. Mientras tanto, seguí con este.</Alert></div>}
            <PlanView plan={c.plan} lastWeight={last?.values.weightKg} />
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => downloadPlan(c.plan, c.patientName)}>Descargar plan</Button>
          </>
        ) : <p className="mt-2 text-sm text-tinta/70">Tu plan aparece acá cuando tu profesional lo publique.</p>}
      </Card>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-verde">Tus mediciones</p>
        {last ? (
          <>
            <h2 className="mt-1 text-lg font-bold">Cómo cambiaste desde la anterior</h2>
            <p className="text-xs text-tinta/60">Última medición: {formatDate(last.takenAt)}{last.corrected ? ' · valor corregido por tu profesional' : ''}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Peso', last.values.weightKg, last.diff.weightKg, 'kg'], ['% grasa', last.derived?.fatPct, last.diff.fatPct, '%'], ['Suma de 6 pliegues', last.derived?.sum6, last.diff.sum6, 'mm'], ['Masa libre de grasa', last.derived?.leanKg, last.diff.leanKg, 'kg']]
                .filter(([, v]) => typeof v === 'number').map(([k, v, d, u]) => (
                  <div key={k} className="rounded-xl bg-niebla p-3">
                    <dt className="text-xs font-semibold text-tinta/60">{k}</dt>
                    <dd className="num font-titulo text-xl font-bold text-azul">{v}<span className="ml-1 text-xs font-normal text-tinta/60">{u}</span></dd>
                    <dd className="text-xs"><Delta value={d} unit={u} /></dd>
                  </div>
                ))}
            </dl>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <EvolutionChart title="Peso" unit="kg" points={pts((m) => m.values.weightKg)} height={140} />
              <EvolutionChart title="% de grasa" unit="%" points={pts((m) => m.derived?.fatPct)} height={140} />
            </div>
          </>
        ) : <p className="mt-2 text-sm text-tinta/70">Tus mediciones aparecen acá después de tu primera consulta.</p>}
      </Card>

      {c.followups.length > 0 && (
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-verde">Seguimiento online</p>
          <ul className="mt-2 divide-y divide-azul/10">
            {c.followups.map((f) => (
              <li key={f.id} className="py-2 text-sm">
                <p className="font-semibold">{formatDate(f.date)} · {KIND[f.kind]}</p>
                {f.text && <p className="text-tinta/80">{f.text}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

function UpcomingItem({ a, now }) {
  const cmd = useCommand()
  const [cancelling, setCancelling] = useState(false)
  const { late, fee } = a.cancelPreview
  return (
    <li className="rounded-xl border border-azul/10 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold first-letter:uppercase">{weekday.format(new Date(a.start))} · {hour(a.start)} h</p>
          <p className="text-sm text-tinta/70">{a.serviceName} · {a.modality === 'online' ? 'Online' : a.roomName}</p>
        </div>
        <Badge status={a.status}>{a.status}</Badge>
      </div>
      {cmd.result ? <div className="mt-2"><Alert tone="success">Cancelamos tu turno{cmd.result.fee ? ` con un cargo de ${formatARS(cmd.result.fee)}` : ' sin cargo'}.</Alert></div> : (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => downloadAppointmentIcs(a)}><Icon name="calendar" className="h-4 w-4" />Agregar al calendario</Button>
          {!cancelling && <Button size="sm" variant="danger" onClick={() => setCancelling(true)}>Cancelar turno</Button>}
        </div>
      )}
      {cancelling && !cmd.result && (
        <div className="mt-3 space-y-2">
          <ErrorBox error={cmd.error} onRefresh={() => cmd.reset()} />
          <Alert tone={late ? 'error' : 'info'} title={late ? `Esta cancelación tiene un cargo de ${formatARS(fee)}` : 'Podés cancelar sin cargo'}>
            {late
              ? `Faltan ${formatDuration(Math.max(0, toMs(a.start) - now))}. Con menos de 24 horas se cobra el 50 % de la prestación.`
              : 'Faltan más de 24 horas, así que se libera el turno sin costo.'}
          </Alert>
          <div className="flex gap-2">
            <Button size="sm" variant="danger" disabled={cmd.pending} onClick={() => cmd.run({ type: 'appointment.cancel', entityId: a.id, expectedRev: a.rev, data: { acceptFee: true } })}>
              {late ? 'Acepto el cargo y cancelo' : 'Sí, cancelar'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(false)}>Volver</Button>
          </div>
        </div>
      )}
    </li>
  )
}
