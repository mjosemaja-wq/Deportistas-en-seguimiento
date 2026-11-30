import { useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, PageTitle, cx } from '../../ui/components.jsx'
import { useCommand, useDb, useUser } from '../../ui/hooks.js'
import { auditView } from '../../db/reports.js'
import { EDITABLE_RULES, CERTIFICATIONS, ROLES } from '../../engine/catalog.js'
import { formatDateTime } from '../../engine/clock.js'

const TABS = [['reglas', 'Reglas'], ['personal', 'Personal'], ['auditoria', 'Auditoría']]

export default function Configuracion() {
  const [tab, setTab] = useState('reglas')
  return (
    <>
      <PageTitle title="Configuración y usuarios" sub="Solo dirección. Cada cambio queda en el registro de auditoría." />
      <div role="tablist" className="mb-4 flex gap-1 border-b border-azul/10">
        {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('border-b-2 px-3 py-2 text-sm font-semibold', tab === k ? 'border-verde text-verde' : 'border-transparent text-tinta/70')}>{l}</button>)}
      </div>
      {tab === 'reglas' && <Reglas />}
      {tab === 'personal' && <Personal />}
      {tab === 'auditoria' && <Auditoria />}
    </>
  )
}

function Reglas() {
  const db = useDb()
  const cmd = useCommand()
  const s = db.settings
  const [f, setF] = useState(() => Object.fromEntries(Object.keys(EDITABLE_RULES).map((k) => [k, String(s[k])])))
  const [reason, setReason] = useState('')
  const [baseRev, setBaseRev] = useState(s.rev)
  const err = cmd.error?.fields || {}
  function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Number(v)]))
    if (cmd.run({ type: 'settings.update', entityId: 'settings', expectedRev: baseRev, data: { ...data, reason } })) setBaseRev(s.rev + 1)
  }
  return (
    <Card className="max-w-2xl">
      <h2 className="text-lg font-bold">Reglas del consultorio</h2>
      <p className="text-sm text-tinta/70">Rigen para los cálculos nuevos. Los cargos, señas y cierres ya registrados conservan sus valores.</p>
      <form className="mt-4 space-y-3" onSubmit={submit} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} onRefresh={() => { setBaseRev(s.rev); setF(Object.fromEntries(Object.keys(EDITABLE_RULES).map((k) => [k, String(s[k])]))); cmd.reset() }} />
        {cmd.result && <Alert tone="success">Reglas guardadas (revisión {cmd.result.rev}).</Alert>}
        {Object.entries(EDITABLE_RULES).map(([k, r]) => (
          <Field key={k} label={`${r.label} (${r.unit})`} error={err[k]} hint={`Entre ${r.min} y ${r.max}.`}>{(a) => <input {...a} className="input num max-w-40" inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} />}</Field>
        ))}
        <Field label="Motivo del cambio (opcional)">{(a) => <input {...a} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <Button type="submit" disabled={cmd.pending}>Guardar reglas</Button>
      </form>
    </Card>
  )
}

function Personal() {
  const db = useDb()
  const staff = db.users.filter((u) => u.role !== 'paciente')
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Card>
        <h2 className="text-lg font-bold">Equipo</h2>
        <ul className="mt-3 divide-y divide-azul/10">{staff.map((u) => <StaffRow key={u.id} u={u} pro={db.professionals.find((p) => p.userId === u.id)} />)}</ul>
      </Card>
      <NewStaff />
    </div>
  )
}

function StaffRow({ u, pro }) {
  const cmd = useCommand()
  const has = pro?.certifications?.includes('antropometria')
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p className="font-semibold">{u.name}</p>
        <p className="text-xs text-tinta/60">{u.email} · {ROLES[u.role]}{pro ? ` · ${pro.title}` : ''}</p>
        {cmd.error && <p className="text-xs text-rojo">{cmd.error.message}</p>}
      </div>
      {pro && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-verde" checked={!!has} disabled={cmd.pending}
            onChange={(e) => cmd.run({ type: 'staff.update_certs', entityId: pro.id, expectedRev: pro.rev, data: { certifications: e.target.checked ? ['antropometria'] : [] } })} />
          Certificación en antropometría
        </label>
      )}
    </li>
  )
}

function NewStaff() {
  const cmd = useCommand()
  const empty = { name: '', email: '', role: 'profesional', password: '', title: 'Nutricionista', focus: '', certifications: [] }
  const [f, setF] = useState(empty)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const err = cmd.error?.fields || {}
  return (
    <Card>
      <h2 className="text-lg font-bold">Alta de personal</h2>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'staff.create', data: f })) setF(empty) }} noValidate>
        <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} />
        {cmd.result && <Alert tone="success">Cuenta creada. Puede ingresar con su correo y la contraseña inicial.</Alert>}
        <Field label="Nombre y apellido" error={err.name}>{(a) => <input {...a} className="input" value={f.name} onChange={set('name')} />}</Field>
        <Field label="Correo" error={err.email}>{(a) => <input {...a} type="email" className="input" value={f.email} onChange={set('email')} />}</Field>
        <Field label="Rol" error={err.role}>{(a) => <select {...a} className="input" value={f.role} onChange={set('role')}><option value="profesional">Profesional</option><option value="recepcion">Recepción</option><option value="direccion">Dirección</option></select>}</Field>
        {f.role !== 'recepcion' && (
          <>
            <Field label="Título" error={err.title}>{(a) => <input {...a} className="input" value={f.title} onChange={set('title')} />}</Field>
            <Field label="Orientación (opcional)">{(a) => <input {...a} className="input" value={f.focus} onChange={set('focus')} />}</Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-verde" checked={f.certifications.includes('antropometria')} onChange={(e) => setF({ ...f, certifications: e.target.checked ? ['antropometria'] : [] })} />{CERTIFICATIONS.antropometria}</label>
          </>
        )}
        <Field label="Contraseña inicial" error={err.password} hint="Demo sin envío de correo: comunicala a mano.">{(a) => <input {...a} type="password" autoComplete="new-password" className="input" value={f.password} onChange={set('password')} />}</Field>
        <Button type="submit" disabled={cmd.pending}>Crear cuenta</Button>
      </form>
    </Card>
  )
}

function Auditoria() {
  const db = useDb()
  const user = useUser()
  const data = auditView(db, user)
  const [view, setView] = useState('events')
  const [q, setQ] = useState('')
  if (!data) return <Empty title="Solo dirección" />
  const list = (view === 'events' ? data.events : data.commands).filter((x) => !q || JSON.stringify(x).toLowerCase().includes(q.toLowerCase())).slice(0, 200)
  return (
    <Card className="p-0 sm:p-0">
      <div className="flex flex-wrap items-center gap-2 p-4">
        <div role="group" className="inline-flex rounded-xl border border-azul/15 p-0.5">
          {[['events', `Eventos (${data.events.length})`], ['commands', `Comandos (${data.commands.length})`]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold', view === k ? 'bg-azul text-white' : 'text-azul')}>{l}</button>
          ))}
        </div>
        <label className="min-w-48 flex-1"><span className="sr-only">Buscar</span><input className="input" type="search" placeholder="Buscar por tipo, entidad, motivo o usuario" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {list.length === 0 ? <div className="p-4"><Empty title="Sin resultados" /></div> : (
        <ul className="divide-y divide-azul/10">
          {list.map((x) => (
            <li key={x.id} className="px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="num text-xs text-tinta/60">{formatDateTime(x.at)}</span>
                <Badge>{x.type}</Badge>
                {view === 'commands' && <Badge status={x.status === 'aplicado' ? 'Agendada' : 'Ausente'}>{x.status}</Badge>}
                <span className="text-xs text-tinta/70">{x.actorName}</span>
              </div>
              {view === 'events' ? (
                <>
                  <p className="mt-0.5">{x.effect}{x.reason ? <span className="text-tinta/70"> · Motivo: {x.reason}</span> : ''}</p>
                  <details className="text-xs"><summary className="cursor-pointer text-azul">Antes / después · comando {x.commandId}</summary>
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-niebla p-2">{JSON.stringify({ antes: x.before, despues: x.after }, null, 1)}</pre></details>
                </>
              ) : (
                <>
                  <p className="mt-0.5 text-xs text-tinta/70">{x.entity} {x.entityId || ''} · revisión esperada {x.expectedRev ?? '—'} · huella {x.fingerprint}{x.error ? ` · ${x.error.code}: ${x.error.message}` : ''}</p>
                  <details className="text-xs"><summary className="cursor-pointer text-azul">Datos del comando</summary><pre className="mt-1 overflow-x-auto rounded-lg bg-niebla p-2">{JSON.stringify(x.data, null, 1)}</pre></details>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
