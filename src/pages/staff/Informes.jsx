import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Card, Empty, Field, PageTitle, Stat } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { reports } from '../../db/reports.js'
import { addDays, formatDate, formatDateTime, startOfDay } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'
import { downloadCsv } from '../../ui/download.js'

const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const fromInput = (s) => startOfDay(new Date(`${s}T12:00:00`).getTime())
/** Indicador sin datos aplicables: «Sin datos», nunca 0 %. */
const pct = (v) => (v === null ? 'Sin datos' : `${(v * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`)
const pctCsv = (v) => (v === null ? '' : (Math.round(v * 1000) / 10).toString().replace('.', ','))
const hours = (m) => `${(m / 60).toLocaleString('es-AR', { maximumFractionDigits: 1 })} h`

export default function Informes() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const [from, setFrom] = useState(toInput(addDays(startOfDay(now), -60)))
  const [to, setTo] = useState(toInput(addDays(startOfDay(now), 14)))
  const range = { from: fromInput(from), to: addDays(fromInput(to), 1), nowMs: now }
  const r = reports(db, user, range)
  if (!r) return <Empty title="Sin acceso">Los informes los ven recepción y dirección.</Empty>
  const tag = `${from}_a_${to}`

  return (
    <>
      <PageTitle title="Informes" sub="Se recalculan siempre desde los registros de origen. Las exportaciones traen las mismas filas que cada tabla." />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Desde">{(p) => <input {...p} type="date" className="input" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />}</Field>
        <Field label="Hasta">{(p) => <input {...p} type="date" className="input" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />}</Field>
        <p className="pb-2 text-xs text-tinta/60">Incluye ambos días.</p>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Stat label="Ingresos del período" value={formatARS(r.income.total)} sub={`${r.income.detail.length} recibos válidos`} />
        <Stat label="Ausentismo" value={pct(r.absence.total.pct)} sub={`${r.absence.total.ausentes} ausencias`} />
        <Stat label="Respuesta promedio" value={r.response.avgHours === null ? 'Sin datos' : `${r.response.avgHours.toLocaleString('es-AR')} h`} sub={`${pct(r.response.inTimePct)} en plazo`} />
        <Stat label="Solicitudes vencidas" value={r.response.vencidasAbiertas} sub={`${r.response.overdue} fuera de plazo en total`} tone={r.response.vencidasAbiertas ? 'alert' : undefined} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Ingresos por mes" note="Suma de cobros no anulados del período."
          onCsv={() => downloadCsv(`ingresos_${tag}.csv`, ['Recibo', 'Fecha', 'Paciente', 'Concepto', 'Medio', 'Importe'], r.income.detail.map((d) => [d.receiptNo, formatDateTime(d.at), d.patient, d.concept, d.method, d.amount]))}
          csvLabel="CSV del detalle">
          {r.income.months.length === 0 ? <Empty title="Sin cobros en el período" /> : (
            <>
              <Table headers={['Mes', 'Recibos', 'Ingresos']} rows={r.income.months.map((m) => [m.month, m.receipts, formatARS(m.total)])} align={[0, 1, 1]}
                foot={['Total', r.income.detail.length, formatARS(r.income.total)]} />
              <div className="mt-2">
                {r.income.reconciled
                  ? <Alert tone="success">Concilia: la suma por mes ({formatARS(r.income.months.reduce((s, m) => s + m.total, 0))}) es igual a los cobros no anulados recalculados desde los movimientos ({formatARS(r.income.sourceTotal)}).</Alert>
                  : <Alert tone="error">No concilia: diferencia de {formatARS(r.income.sourceTotal - r.income.total)}.</Alert>}
              </div>
              {r.income.voided.count > 0 && <p className="mt-2 text-xs text-tinta/60">{r.income.voided.count} cobro(s) anulado(s) por {formatARS(r.income.voided.amount)}: visibles en Cobros, fuera de esta suma.</p>}
            </>
          )}
        </Section>

        <Section title="Ocupación por profesional y consultorio" note="Minutos ocupados por turnos (reservados, confirmados, atendidos y ausentes) sobre minutos abiertos, descontando bloqueos."
          onCsv={() => downloadCsv(`ocupacion_${tag}.csv`, ['Recurso', 'Tipo', 'Turnos', 'Horas ocupadas', 'Horas disponibles', 'Ocupación %'],
            [...r.occupancy.professionals.map((x) => [x.name, 'Profesional', x.turnos, Math.round(x.usedMin / 6) / 10, Math.round(x.availableMin / 6) / 10, pctCsv(x.pct)]),
              ...r.occupancy.rooms.map((x) => [x.name, 'Consultorio', x.turnos, Math.round(x.usedMin / 6) / 10, Math.round(x.availableMin / 6) / 10, pctCsv(x.pct)])])}>
          <Table headers={['Recurso', 'Turnos', 'Ocupado / disponible', 'Ocupación']} align={[0, 1, 1, 1]}
            rows={[...r.occupancy.professionals, ...r.occupancy.rooms].map((x) => [x.name, x.turnos, `${hours(x.usedMin)} / ${hours(x.availableMin)}`, <OccBar key={x.id} v={x.pct} />])} />
          <p className="mt-2 text-xs text-tinta/60">{r.occupancy.online} turnos online (no ocupan consultorio).</p>
        </Section>

        <Section title="Prestaciones por tipo" onCsv={() => downloadCsv(`prestaciones_${tag}.csv`, ['Prestación', 'Atendidos', 'Ausentes', 'Cancelados', 'Agendados'], r.services.map((s) => [s.name, s.atendidos, s.ausentes, s.cancelados, s.agendados]))}>
          <Table headers={['Prestación', 'Atendidos', 'Ausentes', 'Cancelados', 'Agendados']} align={[0, 1, 1, 1, 1]} rows={r.services.map((s) => [s.name, s.atendidos, s.ausentes, s.cancelados, s.agendados])} />
        </Section>

        <Section title="Ausentismo" note="Ausentes sobre turnos cerrados (atendidos + ausentes)."
          onCsv={() => downloadCsv(`ausentismo_${tag}.csv`, ['Profesional', 'Atendidos', 'Ausentes', 'Ausentismo %'], r.absence.rows.map((x) => [x.name, x.atendidos, x.ausentes, pctCsv(x.pct)]))}>
          <Table headers={['Profesional', 'Atendidos', 'Ausentes', 'Ausentismo']} align={[0, 1, 1, 1]} rows={r.absence.rows.map((x) => [x.name, x.atendidos, x.ausentes, pct(x.pct)])}
            foot={['Total', r.absence.total.atendidos, r.absence.total.ausentes, pct(r.absence.total.pct)]} />
        </Section>

        <Section title="Tiempo de respuesta de solicitudes" note="Plazo prometido: 24 horas. Una solicitud vencida cuenta como fuera de plazo aunque después se responda."
          onCsv={() => downloadCsv(`respuesta_${tag}.csv`, ['Solicitud', 'Nombre', 'Recibida', 'Respondida', 'Horas', 'Estado', 'Fuera de plazo'], r.response.rows.map((x) => [x.id, x.name, formatDateTime(x.createdAt), x.respondedAt ? formatDateTime(x.respondedAt) : '', x.hours ?? '', x.status, x.overdue ? 'Sí' : 'No']))}>
          {r.response.rows.length === 0 ? <Empty title="Sin solicitudes en el período" /> : (
            <Table headers={['Nombre', 'Recibida', 'Respuesta', 'Estado']} align={[0, 0, 1, 0]}
              rows={r.response.rows.map((x) => [x.name, formatDate(x.createdAt), x.hours === null ? 'Sin responder' : `${x.hours.toLocaleString('es-AR')} h`, <span key={x.id} className="flex flex-wrap gap-1"><Badge status={x.status}>{x.status}</Badge>{x.overdue && x.status !== 'Vencida' && <Badge status="Ausente">Fuera de plazo</Badge>}</span>])} />
          )}
        </Section>

        {r.followUp && (
          <Section title="Pacientes sin medición reciente" note="Activos sin medición vigente en los últimos días configurados (60 por defecto). Solo dirección."
            onCsv={() => downloadCsv(`sin_medicion_${tag}.csv`, ['Paciente', 'Profesional', 'Última medición', 'Días'], r.followUp.map((x) => [x.name, x.professional, x.lastMeasurement ? formatDate(x.lastMeasurement) : 'Nunca', x.days ?? '']))}>
            {r.followUp.length === 0 ? <Empty title="Todos los pacientes activos tienen medición reciente" /> : (
              <Table headers={['Paciente', 'Profesional', 'Última medición']} align={[0, 0, 1]}
                rows={r.followUp.map((x) => [<Link key={x.id} className="text-azul hover:underline" to={`/equipo/pacientes/${x.id}`}>{x.name}</Link>, x.professional, x.lastMeasurement ? `${formatDate(x.lastMeasurement)} (${x.days} días)` : 'Nunca'])} />
            )}
          </Section>
        )}
      </div>
    </>
  )
}

function Section({ title, note, onCsv, csvLabel = 'Exportar CSV', children }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="text-lg font-bold">{title}</h2>{note && <p className="text-xs text-tinta/60">{note}</p>}</div>
        {onCsv && <Button size="sm" variant="secondary" onClick={onCsv}>{csvLabel}</Button>}
      </div>
      <div className="mt-3">{children}</div>
    </Card>
  )
}

function Table({ headers, rows, foot, align = [] }) {
  const cls = (i) => (align[i] ? 'text-right' : 'text-left')
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead><tr className="border-b border-azul/10 text-xs uppercase tracking-wide text-tinta/60">{headers.map((h, i) => <th key={h} className={`py-2 font-medium ${cls(i)}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, k) => <tr key={k} className="border-b border-azul/5">{r.map((c, i) => <td key={i} className={`num py-1.5 ${cls(i)}`}>{c}</td>)}</tr>)}</tbody>
        {foot && <tfoot><tr className="font-semibold">{foot.map((c, i) => <td key={i} className={`num py-2 ${cls(i)}`}>{c}</td>)}</tr></tfoot>}
      </table>
    </div>
  )
}

/** Barra fina de ocupación con el valor como texto (nunca solo color). */
function OccBar({ v }) {
  if (v === null) return <span className="text-tinta/50">Sin datos</span>
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2 w-16 overflow-hidden rounded-full bg-niebla" aria-hidden="true"><span className="block h-full rounded-full bg-verde" style={{ width: `${Math.min(100, v * 100)}%` }} /></span>
      {pct(v)}
    </span>
  )
}
