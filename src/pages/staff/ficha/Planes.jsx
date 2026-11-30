import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field } from '../../../ui/components.jsx'
import { useCommand } from '../../../ui/hooks.js'
import { SEASONS } from '../../../engine/catalog.js'
import { formatDateTime } from '../../../engine/clock.js'
import { downloadPlan } from '../../../ui/download.js'

export function PlanView({ plan, lastWeight }) {
  return (
    <>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[['Energía', plan.kcal, 'kcal/día'], ['Proteína', plan.proteinGkg, 'g/kg'], ['Carbohidratos', plan.choGkg, 'g/kg']].map(([k, v, u]) => (
          <div key={k} className="rounded-xl bg-niebla p-3">
            <p className="text-xs font-semibold text-tinta/60">{k}</p>
            <p className="num font-titulo text-xl font-bold text-azul">{v ?? '—'}<span className="ml-1 text-xs font-normal text-tinta/60">{u}</span></p>
            {lastWeight && u === 'g/kg' && typeof v === 'number' && <p className="num text-[11px] text-tinta/60">≈ {Math.round(v * lastWeight)} g/día con {lastWeight} kg</p>}
          </div>
        ))}
      </div>
      {plan.meals?.length > 0 && (
        <ol className="mt-3 divide-y divide-azul/10">
          {plan.meals.map((m, i) => <li key={i} className="grid grid-cols-[56px_1fr] gap-2 py-2 text-sm"><span className="num font-semibold text-verde">{m.time}</span><span><strong>{m.name}.</strong> {m.description}</span></li>)}
        </ol>
      )}
      {plan.sections?.map((s) => <div key={s.title} className="mt-2 text-sm"><p className="font-semibold">{s.title}</p><ul className="list-disc pl-5">{s.items.map((it) => <li key={it}>{it}</li>)}</ul></div>)}
      {plan.patientMessage && <p className="mt-3 rounded-xl bg-verde-50 p-3 text-sm">{plan.patientMessage}</p>}
    </>
  )
}

export default function Planes({ chart }) {
  const cur = chart.currentPlan
  const draft = chart.draft
  const [editing, setEditing] = useState(false)
  const lastWeight = chart.series[chart.series.length - 1]?.values.weightKg
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Versión vigente (la ve el paciente)</p>
            <h2 className="text-lg font-bold">{cur ? cur.title : 'Sin plan publicado'}</h2>
          </div>
          {cur && <Badge status={cur.status}>{cur.status}</Badge>}
        </div>
        {cur ? (
          <>
            <p className="text-xs text-tinta/60">Versión {cur.version} · {cur.season ? SEASONS[cur.season] : 'Sin período'} · publicada {formatDateTime(cur.publishedAt)} · {cur.authorName}</p>
            {cur.status === 'A revisar' && <div className="mt-3"><Alert tone="warning" title="A revisar">{cur.reviewReason}. El paciente sigue viendo esta versión hasta que publiques una nueva.</Alert></div>}
            <PlanView plan={cur} lastWeight={lastWeight} />
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => downloadPlan(cur, chart.patient.name)}>Descargar plan</Button>
          </>
        ) : <div className="mt-3"><Empty title="Todavía no hay plan">Armá un borrador y publicalo al portal.</Empty></div>}
      </Card>

      <div className="space-y-4">
        {chart.canWrite && (editing ? <DraftForm chart={chart} draft={draft} base={draft || cur} onDone={() => setEditing(false)} /> : (
          <Card>
            <h2 className="text-lg font-bold">Borrador</h2>
            {draft ? (
              <>
                <p className="text-xs text-tinta/60">Versión {draft.version} · {draft.title} · no visible para el paciente</p>
                <PlanView plan={draft} lastWeight={lastWeight} />
                <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Editar borrador</Button><PublishButton draft={draft} current={cur} /></div>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-tinta/70">Partí de la versión vigente o empezá de cero. Los valores los definís vos: el sistema no los calcula.</p>
                <Button size="sm" className="mt-3" onClick={() => setEditing(true)}>Nuevo borrador</Button>
              </>
            )}
          </Card>
        ))}
        <Card>
          <h2 className="text-lg font-bold">Versiones</h2>
          {chart.plans.length === 0 ? <div className="mt-3"><Empty title="Sin versiones" /></div> : (
            <ul className="mt-2 divide-y divide-azul/10 text-sm">
              {chart.plans.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>v{p.version} · {p.title}<span className="block text-xs text-tinta/60">{p.publishedAt ? `Publicado ${formatDateTime(p.publishedAt)}` : `Creado ${formatDateTime(p.createdAt)}`}{p.archivedAt ? ` · histórico desde ${formatDateTime(p.archivedAt)}` : ''}</span></span>
                  <Badge status={p.status}>{p.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

function PublishButton({ draft, current }) {
  const cmd = useCommand()
  const [confirm, setConfirm] = useState(false)
  if (!confirm) return <Button size="sm" onClick={() => setConfirm(true)}>Publicar al portal</Button>
  return (
    <div className="w-full space-y-2 rounded-xl border border-verde/40 bg-verde-50 p-3 text-sm">
      <ErrorBox error={cmd.error} onRefresh={() => { cmd.reset(); setConfirm(false) }} />
      <p>{current ? `La versión ${current.version} pasa a Histórico y el paciente ve solo la versión ${draft.version}.` : `El paciente va a ver la versión ${draft.version} en su portal.`}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={cmd.pending} onClick={() => cmd.run({ type: 'plan.publish', entityId: draft.id, expectedRev: draft.rev })}>Sí, publicar</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Volver</Button>
      </div>
    </div>
  )
}

function DraftForm({ chart, draft, base, onDone }) {
  const cmd = useCommand()
  const [f, setF] = useState({
    title: base?.title || `Plan · ${chart.patient.sport}`, season: base?.season ?? chart.patient.season ?? '', kcal: base?.kcal ?? '', proteinGkg: base?.proteinGkg ?? '', choGkg: base?.choGkg ?? '',
    meals: base?.meals?.length ? base.meals : [{ name: 'Desayuno', time: '08:00', description: '' }], patientMessage: base?.patientMessage || '',
  })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const setMeal = (i, k, v) => setF({ ...f, meals: f.meals.map((m, j) => (j === i ? { ...m, [k]: v } : m)) })
  const err = cmd.error?.fields || {}
  const dec = (s) => Number(String(s).replace(',', '.'))
  function submit(e) {
    e.preventDefault()
    if (cmd.run({ type: 'plan.save_draft', expectedRev: draft?.rev, data: { patientId: chart.patient.id, ...f, season: f.season || null, kcal: dec(f.kcal), proteinGkg: dec(f.proteinGkg), choGkg: dec(f.choGkg) } })) onDone()
  }
  return (
    <Card className="border-verde/40">
      <h2 className="text-lg font-bold">{draft ? `Editar borrador v${draft.version}` : 'Nuevo borrador'}</h2>
      <form className="mt-3 space-y-3" onSubmit={submit} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} onRefresh={onDone} />
        {cmd.error?.code === 'VALIDATION' && <Alert tone="error">Revisá los campos marcados.</Alert>}
        <Field label="Título" error={err.title}>{(a) => <input {...a} className="input" value={f.title} onChange={set('title')} />}</Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Período" error={err.season}>{(a) => <select {...a} className="input" value={f.season} onChange={set('season')}><option value="">Sin período</option>{Object.entries(SEASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
          <Field label="Energía (kcal/día)" error={err.kcal}>{(a) => <input {...a} className="input num" inputMode="numeric" value={f.kcal} onChange={set('kcal')} />}</Field>
          <Field label="Proteína (g/kg)" error={err.proteinGkg}>{(a) => <input {...a} className="input num" inputMode="decimal" value={f.proteinGkg} onChange={set('proteinGkg')} />}</Field>
          <Field label="Carbohidratos (g/kg)" error={err.choGkg}>{(a) => <input {...a} className="input num" inputMode="decimal" value={f.choGkg} onChange={set('choGkg')} />}</Field>
        </div>
        <fieldset className="min-w-0">
          <legend className="label">Plantilla de comidas</legend>
          {err.meals && <p className="mb-1 text-sm font-medium text-rojo">{err.meals}</p>}
          <div className="space-y-2">
            {f.meals.map((m, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px] gap-2 rounded-xl bg-niebla p-2 sm:grid-cols-[140px_80px_1fr_auto]">
                <input className="input py-1.5" aria-label={`Comida ${i + 1}: nombre`} value={m.name} onChange={(e) => setMeal(i, 'name', e.target.value)} placeholder="Comida" />
                <input className="input num py-1.5" aria-label={`Comida ${i + 1}: hora`} value={m.time} onChange={(e) => setMeal(i, 'time', e.target.value)} placeholder="08:00" />
                <input className="input col-span-2 py-1.5 sm:col-span-1" aria-label={`Comida ${i + 1}: descripción`} value={m.description} onChange={(e) => setMeal(i, 'description', e.target.value)} placeholder="Qué incluye" />
                <button type="button" className="text-xs font-semibold text-rojo underline" onClick={() => setF({ ...f, meals: f.meals.filter((_, j) => j !== i) })}>Quitar</button>
              </div>
            ))}
          </div>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setF({ ...f, meals: [...f.meals, { name: '', time: '', description: '' }] })}>Agregar comida</Button>
        </fieldset>
        <Field label="Mensaje para el paciente (opcional)">{(a) => <textarea {...a} className="input min-h-16" value={f.patientMessage} onChange={set('patientMessage')} />}</Field>
        <div className="flex gap-2"><Button type="submit" disabled={cmd.pending}>Guardar borrador</Button><Button variant="ghost" onClick={onDone}>Cancelar</Button></div>
      </form>
    </Card>
  )
}
