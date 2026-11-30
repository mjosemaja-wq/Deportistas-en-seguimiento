import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field } from '../../../ui/components.jsx'
import { useCommand } from '../../../ui/hooks.js'
import { formatDateTime } from '../../../engine/clock.js'

const SECTIONS = [['clinica', 'Clínica'], ['alimentaria', 'Alimentaria'], ['deportiva', 'Deportiva'], ['entrenamiento', 'Entrenamiento']]

export default function Historia({ chart }) {
  const current = chart.history.find((h) => h.status === 'vigente')
  const [edit, setEdit] = useState(false)
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        {edit ? <HistoryForm chart={chart} current={current} onDone={() => setEdit(false)} /> : (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">Historia y anamnesis</h2>
                <p className="text-xs text-tinta/60">{current ? `Versión ${current.version} · ${current.authorName} · ${formatDateTime(current.createdAt)}` : 'Sin historia cargada'}</p>
              </div>
              {chart.canWrite && <Button size="sm" onClick={() => setEdit(true)}>{current ? 'Nueva versión' : 'Cargar historia'}</Button>}
            </div>
            {current ? (
              <dl className="mt-3 space-y-3">
                {SECTIONS.map(([k, label]) => <div key={k}><dt className="text-xs font-semibold uppercase tracking-wide text-verde">{label}</dt><dd className="mt-0.5 whitespace-pre-line text-sm">{current.content?.[k] || '—'}</dd></div>)}
              </dl>
            ) : <div className="mt-3"><Empty title="Todavía no hay historia">Se carga en la primera consulta.</Empty></div>}
          </Card>
        )}
        {chart.history.length > 1 && (
          <Card>
            <h3 className="font-bold">Versiones anteriores</h3>
            <ul className="mt-2 space-y-2">
              {chart.history.filter((h) => h.status !== 'vigente').map((h) => (
                <li key={h.id}>
                  <details className="rounded-xl border border-azul/10 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">Versión {h.version} · {formatDateTime(h.createdAt)} · {h.authorName} <Badge status="Histórico" className="ml-1">Histórica</Badge></summary>
                    <dl className="mt-2 space-y-2 text-sm">{SECTIONS.map(([k, label]) => <div key={k}><dt className="text-xs font-semibold text-tinta/60">{label}</dt><dd>{h.content?.[k] || '—'}</dd></div>)}</dl>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <Notes chart={chart} />
    </div>
  )
}

function HistoryForm({ chart, current, onDone }) {
  const cmd = useCommand()
  const [content, setContent] = useState(() => Object.fromEntries(SECTIONS.map(([k]) => [k, current?.content?.[k] || ''])))
  const [baseVersion, setBaseVersion] = useState(current?.version || 0)
  function submit(e) {
    e.preventDefault()
    if (cmd.run({ type: 'history.save', expectedRev: baseVersion, data: { patientId: chart.patient.id, content } })) onDone()
  }
  return (
    <Card className="border-verde/40">
      <h2 className="text-lg font-bold">{current ? `Nueva versión (parte de la ${current.version})` : 'Cargar historia'}</h2>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={() => { setBaseVersion(chart.history.find((h) => h.status === 'vigente')?.version || 0); cmd.reset() }} />
        {cmd.error?.code === 'VALIDATION' && <Alert tone="error">{cmd.error.message}</Alert>}
        {SECTIONS.map(([k, label]) => (
          <Field key={k} label={label}>{(a) => <textarea {...a} className="input min-h-24" value={content[k]} onChange={(e) => setContent({ ...content, [k]: e.target.value })} maxLength={2000} />}</Field>
        ))}
        <div className="flex gap-2"><Button type="submit" disabled={cmd.pending}>Guardar versión</Button><Button variant="ghost" onClick={onDone}>Cancelar</Button></div>
        <p className="text-xs text-tinta/60">La versión anterior se conserva completa. Si otra persona guardó mientras tanto, te avisamos y no se pisa nada.</p>
      </form>
    </Card>
  )
}

function Notes({ chart }) {
  const cmd = useCommand()
  const [text, setText] = useState('')
  return (
    <Card className="h-fit border-ambar/50">
      <h2 className="text-lg font-bold">Notas internas</h2>
      <p className="text-xs text-tinta/60">Las ve solo el equipo con acceso a la ficha. Nunca llegan al portal del paciente.</p>
      {chart.canWrite && (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'note.add', data: { patientId: chart.patient.id, text } })) { setText(''); cmd.reset() } }}>
          <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} />
          <Field label="Nueva nota" error={cmd.error?.fields?.text}>{(a) => <textarea {...a} className="input min-h-20" value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          <Button type="submit" size="sm" disabled={cmd.pending}>Agregar nota</Button>
        </form>
      )}
      {chart.notes.length === 0 ? <div className="mt-3"><Empty title="Sin notas" /></div> : (
        <ul className="mt-3 space-y-2">
          {chart.notes.map((n) => <li key={n.id} className="rounded-xl bg-ambar-50 p-3 text-sm"><p>{n.text}</p><p className="mt-1 text-xs text-tinta/60">{n.authorName} · {formatDateTime(n.createdAt)}</p></li>)}
        </ul>
      )}
    </Card>
  )
}
