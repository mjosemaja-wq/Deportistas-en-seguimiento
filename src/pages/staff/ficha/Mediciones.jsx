import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, cx } from '../../../ui/components.jsx'
import { useCommand, useNow } from '../../../ui/hooks.js'
import { EvolutionChart, Delta } from '../../../ui/charts.jsx'
import { SKINFOLDS, PERIMETERS, DIAMETERS, MEASUREMENT_RANGES } from '../../../engine/rules.js'
import { formatDate, formatDateTime, toMs } from '../../../engine/clock.js'

const LABEL = { triceps: 'Tríceps', subescapular: 'Subescapular', supraespinal: 'Supraespinal', abdominal: 'Abdominal', muslo: 'Muslo', pantorrilla: 'Pantorrilla', cintura: 'Cintura', cadera: 'Cadera', brazo: 'Brazo', humero: 'Húmero (biepicondilar)', femur: 'Fémur (biepicondilar)', muneca: 'Muñeca (biestiloideo)' }
const PROTOCOL = { pliegues: 'Antropometría (pliegues)', bioimpedancia: 'Bioimpedancia', basica: 'Básica (peso, talla, perímetros)' }
const DERIVED = [['bmi', 'IMC', 'kg/m²', 1], ['sum6', 'Suma de 6 pliegues', 'mm', 1], ['fatPct', '% grasa', '%', 1], ['fatKg', 'Masa grasa', 'kg', 1], ['leanKg', 'Masa libre de grasa', 'kg', 1], ['whr', 'Cintura/cadera', '', 2]]

export default function Mediciones({ chart }) {
  const [form, setForm] = useState(null) // null | 'new' | measurement (corrección)
  const series = chart.series
  const last = series[series.length - 1]
  const point = (f) => series.map((m) => ({ x: toMs(m.takenAt), y: f(m) }))
  const groups = groupVersions(chart.allMeasurements)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-tinta/70">Los derivados se calculan en la base con fórmulas documentadas. El sistema no sugiere nada: solo registra lo que mide el profesional.</p>
        {chart.canWrite && !form && <Button onClick={() => setForm('new')}>Nueva medición</Button>}
      </div>
      {form && <MeasurementForm chart={chart} base={form === 'new' ? null : form} onDone={() => setForm(null)} />}

      {last ? (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">Última medición · {formatDate(last.takenAt)}</h2>
            <p className="text-xs text-tinta/60">{PROTOCOL[last.protocol]} · {last.authorName}{last.version > 1 ? ` · versión ${last.version} (corregida)` : ''}</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <BigNumber label="Peso" value={last.values.weightKg} unit="kg" diff={last.diff.weightKg} />
            {DERIVED.filter(([k]) => typeof last.derived?.[k] === 'number').map(([k, label, unit, dec]) => <BigNumber key={k} label={label} value={last.derived[k]} unit={unit} diff={last.diff[k]} dec={dec} />)}
          </div>
          <p className="mt-2 text-xs text-tinta/60">Diferencias contra la medición vigente anterior{series.length > 1 ? ` (${formatDate(series[series.length - 2].takenAt)})` : ': es la primera'}.</p>
        </Card>
      ) : <Empty title="Sin mediciones">Cargá la primera en la consulta inicial.</Empty>}

      {series.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          <EvolutionChart title="Peso" unit="kg" points={point((m) => m.values.weightKg)} />
          <EvolutionChart title="% de grasa" unit="%" points={point((m) => m.derived?.fatPct)} />
          <EvolutionChart title="Suma de 6 pliegues" unit="mm" points={point((m) => m.derived?.sum6)} />
        </div>
      )}

      <Card>
        <h2 className="text-lg font-bold">Registro de mediciones</h2>
        {groups.length === 0 ? <div className="mt-3"><Empty title="Sin registros" /></div> : (
          <ul className="mt-3 space-y-2">
            {groups.map((g) => <MeasurementRow key={g.current.groupId} g={g} canWrite={chart.canWrite} onCorrect={() => setForm(g.current)} />)}
          </ul>
        )}
      </Card>
    </div>
  )
}

function groupVersions(all) {
  const map = new Map()
  for (const m of all) {
    if (!map.has(m.groupId)) map.set(m.groupId, [])
    map.get(m.groupId).push(m)
  }
  return [...map.values()].map((list) => {
    list.sort((a, b) => b.version - a.version)
    return { current: list.find((m) => m.status === 'vigente') || list[0], previous: list.filter((m) => m.status !== 'vigente') }
  }).sort((a, b) => toMs(b.current.takenAt) - toMs(a.current.takenAt))
}

function BigNumber({ label, value, unit, diff, dec = 1 }) {
  return (
    <div className="rounded-xl bg-niebla p-3">
      <p className="text-xs font-semibold text-tinta/60">{label}</p>
      <p className="num font-titulo text-2xl font-bold text-azul">{value.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}<span className="ml-1 text-xs font-normal text-tinta/60">{unit}</span></p>
      <p className="text-xs"><Delta value={diff} unit={unit} decimals={dec} /></p>
    </div>
  )
}

function ValuesTable({ m }) {
  const v = m.values
  const rows = [['Peso', v.weightKg, 'kg'], ['Talla', v.heightCm, 'cm'], ...(v.bioFatPct !== undefined ? [['% grasa (equipo)', v.bioFatPct, '%']] : []),
    ...SKINFOLDS.filter((k) => v.skinfolds?.[k] !== undefined).map((k) => [`Pliegue ${LABEL[k].toLowerCase()}`, v.skinfolds[k], 'mm']),
    ...PERIMETERS.filter((k) => v.perimeters?.[k] !== undefined).map((k) => [`Perímetro ${LABEL[k].toLowerCase()}`, v.perimeters[k], 'cm']),
    ...DIAMETERS.filter((k) => v.diameters?.[k] !== undefined).map((k) => [`Diámetro ${LABEL[k].toLowerCase()}`, v.diameters[k], 'cm'])]
  return (
    <div className="grid gap-x-6 text-xs sm:grid-cols-2">
      {rows.map(([k, val, u]) => <div key={k} className="flex justify-between border-b border-azul/5 py-0.5"><span className="text-tinta/60">{k}</span><span className="num">{val} {u}</span></div>)}
      {DERIVED.filter(([k]) => typeof m.derived?.[k] === 'number').map(([k, label, u]) => <div key={k} className="flex justify-between border-b border-azul/5 py-0.5"><span className="font-semibold text-verde">{label} (calculado)</span><span className="num font-semibold">{m.derived[k]} {u}</span></div>)}
    </div>
  )
}

function MeasurementRow({ g, canWrite, onCorrect }) {
  const m = g.current
  return (
    <li className="rounded-xl border border-azul/10 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{formatDateTime(m.takenAt)} · {PROTOCOL[m.protocol]} {m.selfReported && <Badge className="ml-1">Autorreportado</Badge>}</p>
          <p className="text-xs text-tinta/60">Versión {m.version} · {m.authorName} · cargado {formatDateTime(m.createdAt)}{m.correctionReason ? ` · Motivo: ${m.correctionReason}` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          {m.version > 1 && <Badge status="Contactada">Corregida (v{m.version})</Badge>}
          {canWrite && <Button size="sm" variant="secondary" onClick={onCorrect}>Corregir</Button>}
        </div>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold text-azul">Ver valores{g.previous.length ? ` y ${g.previous.length} versión anterior` : ''}</summary>
        <div className="mt-2"><ValuesTable m={m} /></div>
        {g.previous.map((o) => (
          <div key={o.id} className="mt-3 rounded-lg bg-niebla p-2 opacity-80">
            <p className="mb-1 text-xs font-semibold">Versión {o.version} · <Badge status="Descartada">Corregida</Badge> · {o.authorName} · {formatDateTime(o.createdAt)}</p>
            <ValuesTable m={o} />
          </div>
        ))}
      </details>
    </li>
  )
}

const toForm = (v = {}) => ({
  weightKg: v.weightKg ?? '', heightCm: v.heightCm ?? '', bioFatPct: v.bioFatPct ?? '',
  skinfolds: Object.fromEntries(SKINFOLDS.map((k) => [k, v.skinfolds?.[k] ?? ''])),
  perimeters: Object.fromEntries(PERIMETERS.map((k) => [k, v.perimeters?.[k] ?? ''])),
  diameters: Object.fromEntries(DIAMETERS.map((k) => [k, v.diameters?.[k] ?? ''])),
})
const parse = (s) => (s === '' || s === null || s === undefined ? '' : Number(String(s).replace(',', '.')))
const toPayload = (f, protocol) => ({
  weightKg: parse(f.weightKg), heightCm: parse(f.heightCm), bioFatPct: protocol === 'bioimpedancia' ? parse(f.bioFatPct) : '',
  skinfolds: protocol === 'pliegues' ? Object.fromEntries(SKINFOLDS.map((k) => [k, parse(f.skinfolds[k])])) : {},
  perimeters: Object.fromEntries(PERIMETERS.map((k) => [k, parse(f.perimeters[k])])),
  diameters: protocol === 'pliegues' ? Object.fromEntries(DIAMETERS.map((k) => [k, parse(f.diameters[k])])) : {},
})

function MeasurementForm({ chart, base, onDone }) {
  const cmd = useCommand()
  const now = useNow()
  const [protocol, setProtocol] = useState(base?.protocol || (chart.myCertified ? 'pliegues' : 'basica'))
  const [f, setF] = useState(toForm(base?.values))
  const [date, setDate] = useState(new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 10))
  const [appointmentId, setAppointmentId] = useState('')
  const [reason, setReason] = useState('')
  const err = cmd.error?.fields || {}
  const attended = chart.appointments.filter((a) => a.status === 'Atendido').slice(0, 10)
  const num = (path, label, unit, rangeKey) => {
    const [group, key] = path.includes('.') ? path.split('.') : [null, path]
    const value = group ? f[group][key] : f[key]
    const [min, max] = MEASUREMENT_RANGES[rangeKey]
    return (
      <Field key={path} label={`${label} (${unit})`} error={err[path]}>{(a) => (
        <input {...a} className="input num py-2" inputMode="decimal" value={value} placeholder={`${min}–${max}`}
          onChange={(e) => setF(group ? { ...f, [group]: { ...f[group], [key]: e.target.value } } : { ...f, [key]: e.target.value })} />
      )}</Field>
    )
  }
  function submit(e) {
    e.preventDefault()
    const values = toPayload(f, protocol)
    const ok = base
      ? cmd.run({ type: 'measurement.correct', entityId: base.id, expectedRev: base.version, data: { reason, protocol, values } })
      : cmd.run({ type: 'measurement.add', data: { patientId: chart.patient.id, protocol, values, appointmentId: appointmentId || null, takenAt: new Date(`${date}T12:00:00`).toISOString() } })
    if (ok) onDone()
  }
  return (
    <Card className="border-verde/40">
      <h2 className="text-lg font-bold">{base ? `Corregir medición del ${formatDate(base.takenAt)} (versión ${base.version})` : 'Nueva medición'}</h2>
      {base && <p className="mt-1 text-sm text-tinta/70">Se crea la versión {base.version + 1}; la actual queda guardada e identificada como corregida. El plan y los cobros no cambian.</p>}
      <form className="mt-3 space-y-4" onSubmit={submit} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} onRefresh={onDone} />
        {cmd.error?.code === 'VALIDATION' && <Alert tone="error" title="Revisá los valores marcados">{cmd.error.message}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Protocolo">{(a) => (
            <select {...a} className="input" value={protocol} onChange={(e) => setProtocol(e.target.value)}>
              <option value="pliegues" disabled={!chart.myCertified}>Antropometría (pliegues){chart.myCertified ? '' : ' · requiere certificación'}</option>
              <option value="bioimpedancia">Bioimpedancia</option>
              <option value="basica">Básica</option>
            </select>
          )}</Field>
          {!base && <Field label="Fecha" error={err.takenAt}>{(a) => <input {...a} type="date" className="input" value={date} max={new Date(now).toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} />}</Field>}
          {!base && <Field label="Turno (opcional)">{(a) => <select {...a} className="input" value={appointmentId} onChange={(e) => setAppointmentId(e.target.value)}><option value="">Sin turno vinculado</option>{attended.map((x) => <option key={x.id} value={x.id}>{formatDate(x.start)} · {x.serviceName}</option>)}</select>}</Field>}
        </div>
        <fieldset className="min-w-0"><legend className="label">Básicos</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {num('weightKg', 'Peso', 'kg', 'weightKg')}{num('heightCm', 'Talla', 'cm', 'heightCm')}
            {protocol === 'bioimpedancia' && num('bioFatPct', '% grasa del equipo', '%', 'bioFatPct')}
          </div>
        </fieldset>
        {protocol === 'pliegues' && (
          <fieldset className="min-w-0"><legend className="label">Pliegues (mm)</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{SKINFOLDS.map((k) => num(`skinfolds.${k}`, LABEL[k], 'mm', 'skinfold'))}</div>
          </fieldset>
        )}
        <fieldset className="min-w-0"><legend className="label">Perímetros (cm, opcionales)</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{PERIMETERS.map((k) => num(`perimeters.${k}`, LABEL[k], 'cm', 'perimeter'))}</div>
        </fieldset>
        {protocol === 'pliegues' && (
          <fieldset className="min-w-0"><legend className="label">Diámetros óseos (cm, opcionales)</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{DIAMETERS.map((k) => num(`diameters.${k}`, LABEL[k], 'cm', 'diameter'))}</div>
          </fieldset>
        )}
        {base && <Field label="Motivo de la corrección" error={err.reason}>{(a) => <input {...a} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: se tipeó 87 en lugar de 78 kg" />}</Field>}
        <div className={cx('flex gap-2')}>
          <Button type="submit" disabled={cmd.pending}>{base ? 'Guardar corrección' : 'Guardar medición'}</Button>
          <Button variant="ghost" onClick={onDone}>Cancelar</Button>
        </div>
      </form>
    </Card>
  )
}
