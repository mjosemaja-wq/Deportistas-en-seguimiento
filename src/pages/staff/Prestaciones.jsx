import { useState } from 'react'
import { Alert, Badge, Button, Card, ErrorBox, Field, PageTitle } from '../../ui/components.jsx'
import { useCommand, useDb, useNow } from '../../ui/hooks.js'
import { catalogView } from '../../db/queries.js'
import { SERVICE_LINES, SERVICE_KINDS, CERTIFICATIONS } from '../../engine/catalog.js'
import { addDays, formatDate, startOfDay, toMs } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'

const LINES = [...Object.values(SERVICE_LINES), 'Seguimiento']
const DAYS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' }
const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const TIMES = Array.from({ length: 91 }, (_, i) => 7 * 60 + i * 10)

export default function Prestaciones() {
  const db = useDb()
  const now = useNow()
  const { services, rooms } = catalogView(db, now)
  const [editing, setEditing] = useState(null) // id | 'new'

  return (
    <>
      <PageTitle title="Prestaciones y consultorios" sub="Los precios se cargan con fecha de vigencia y nunca se pisan: los turnos ya agendados conservan su precio."
        actions={<Button onClick={() => setEditing('new')}>Nueva prestación</Button>} />
      {editing === 'new' && <div className="mb-4"><ServiceForm onDone={() => setEditing(null)} /></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {services.map((s) => editing === s.id
          ? <ServiceForm key={s.id} service={s} onDone={() => setEditing(null)} />
          : <ServiceCard key={s.id} s={s} now={now} onEdit={() => setEditing(s.id)} />)}
      </div>
      <h2 className="mb-3 mt-8 text-xl font-bold">Consultorios</h2>
      <div className="grid gap-4 lg:grid-cols-2">{rooms.map((r) => <RoomCard key={r.id} room={r} />)}</div>
    </>
  )
}

function ServiceCard({ s, now, onEdit }) {
  const cmd = useCommand()
  const [confirm, setConfirm] = useState(false)
  return (
    <Card className={s.active === false ? 'opacity-70' : ''}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{s.name}</h3>
          <p className="text-sm text-tinta/70">{s.line} · {SERVICE_KINDS[s.kind]} · {s.duration} min · {s.modality === 'online' ? 'Online' : 'Presencial'}</p>
        </div>
        <div className="text-right">
          <p className="num font-titulo text-2xl font-bold text-azul">{s.currentPrice ? formatARS(s.currentPrice.amount) : '—'}</p>
          {s.active === false ? <Badge status="Cancelado">Dada de baja</Badge> : <Badge status="Agendada">Activa</Badge>}
        </div>
      </div>
      {s.requiresCert && <p className="mt-2 text-sm"><span className="font-semibold">Requisito:</span> {CERTIFICATIONS[s.requiresCert]}</p>}
      {s.prep && <p className="mt-1 text-sm"><span className="font-semibold">Preparación:</span> {s.prep}</p>}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-azul">Precios con vigencia ({s.prices.length})</summary>
        <ul className="mt-2 divide-y divide-azul/10 text-sm">
          {s.prices.map((p) => {
            const future = toMs(p.validFrom) > now
            const current = s.currentPrice?.id === p.id
            return (
              <li key={p.id} className="flex justify-between py-1.5">
                <span>Desde {formatDate(p.validFrom)} {current && <Badge status="Agendada" className="ml-1">Vigente</Badge>}{future && <Badge className="ml-1">Futuro</Badge>}</span>
                <span className="num font-semibold">{formatARS(p.amount)}</span>
              </li>
            )
          })}
        </ul>
        <PriceForm s={s} now={now} />
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onEdit}>Editar</Button>
        {!confirm ? <Button size="sm" variant={s.active === false ? 'primary' : 'danger'} onClick={() => setConfirm(true)}>{s.active === false ? 'Reactivar' : 'Dar de baja'}</Button> : (
          <div className="w-full rounded-xl border border-rojo/30 bg-rojo-50 p-3 text-sm">
            <ErrorBox error={cmd.error} />
            <p>{s.active === false ? 'Vuelve a ofrecerse en el sitio y en la agenda.' : `Deja de ofrecerse para turnos nuevos. Los ${s.futureAppointments} turnos ya agendados se mantienen.`}</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant={s.active === false ? 'primary' : 'danger'} onClick={() => { if (cmd.run({ type: 'service.set_active', entityId: s.id, expectedRev: s.rev, data: { active: s.active === false } })) setConfirm(false) }}>Sí, {s.active === false ? 'reactivar' : 'dar de baja'}</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Volver</Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

function PriceForm({ s, now }) {
  const cmd = useCommand()
  const [amount, setAmount] = useState('')
  const [validFrom, setValidFrom] = useState(toInput(addDays(startOfDay(now), 7)))
  const err = cmd.error?.fields || {}
  return (
    <form className="mt-3 grid gap-2 rounded-xl bg-niebla p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'price.add', data: { serviceId: s.id, amount: Number(amount), validFrom: new Date(`${validFrom}T12:00:00`).toISOString() } })) setAmount('') }}>
      <Field label="Nuevo precio" error={err.amount}>{(p) => <input {...p} className="input num" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Ej.: 44000" />}</Field>
      <Field label="Rige desde" error={err.validFrom}>{(p) => <input {...p} type="date" className="input" value={validFrom} min={toInput(now)} onChange={(e) => setValidFrom(e.target.value)} />}</Field>
      <Button type="submit" size="sm" disabled={cmd.pending}>Agregar</Button>
      {cmd.result && <p className="text-xs font-semibold text-verde sm:col-span-3">Precio cargado. Los turnos ya agendados conservan el anterior.</p>}
    </form>
  )
}

function ServiceForm({ service, onDone }) {
  const cmd = useCommand()
  const [f, setF] = useState(service
    ? { name: service.name, line: service.line, kind: service.kind, modality: service.modality, duration: service.duration, requiresCert: service.requiresCert || '', prep: service.prep || '', includes: service.includes || '' }
    : { name: '', line: 'Nutrición deportiva', kind: 'control', modality: 'presencial', duration: 30, requiresCert: '', prep: '', includes: '', price: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const err = cmd.error?.fields || {}
  function submit(e) {
    e.preventDefault()
    const data = { ...f, duration: Number(f.duration), requiresCert: f.requiresCert || null, price: f.price ? Number(f.price) : undefined }
    if (cmd.run({ type: 'service.save', entityId: service?.id, expectedRev: service?.rev, data })) onDone()
  }
  return (
    <Card className="border-verde/40">
      <h3 className="text-lg font-bold">{service ? `Editar ${service.name}` : 'Nueva prestación'}</h3>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={onDone} />
        {cmd.error?.code === 'VALIDATION' && <Alert tone="error">Revisá los campos marcados.</Alert>}
        <Field label="Nombre" error={err.name}>{(p) => <input {...p} className="input" value={f.name} onChange={set('name')} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Línea" error={err.line}>{(p) => <select {...p} className="input" value={f.line} onChange={set('line')}>{LINES.map((l) => <option key={l}>{l}</option>)}</select>}</Field>
          <Field label="Tipo" error={err.kind}>{(p) => <select {...p} className="input" value={f.kind} onChange={set('kind')}>{Object.entries(SERVICE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
          <Field label="Modalidad" error={err.modality}>{(p) => <select {...p} className="input" value={f.modality} onChange={set('modality')}><option value="presencial">Presencial</option><option value="online">Online</option></select>}</Field>
          <Field label="Duración (min)" error={err.duration}>{(p) => <select {...p} className="input" value={f.duration} onChange={set('duration')}>{[10, 20, 30, 40, 50, 60, 90, 120].map((d) => <option key={d} value={d}>{d}</option>)}</select>}</Field>
          <Field label="Requisito" error={err.requiresCert}>{(p) => <select {...p} className="input" value={f.requiresCert} onChange={set('requiresCert')}><option value="">Ninguno</option>{Object.entries(CERTIFICATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
          {!service && <Field label="Precio inicial (rige hoy)" error={err.price}>{(p) => <input {...p} className="input num" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, '') })} />}</Field>}
        </div>
        <Field label="Preparación que ve el paciente (opcional)">{(p) => <textarea {...p} className="input min-h-20" value={f.prep} onChange={set('prep')} />}</Field>
        <Field label="Qué incluye (opcional)">{(p) => <input {...p} className="input" value={f.includes} onChange={set('includes')} />}</Field>
        <div className="flex gap-2"><Button type="submit" disabled={cmd.pending}>Guardar</Button><Button variant="ghost" onClick={onDone}>Cancelar</Button></div>
        {service && <p className="text-xs text-tinta/60">El precio se cambia aparte, con fecha de vigencia.</p>}
      </form>
    </Card>
  )
}

function RoomCard({ room }) {
  const cmd = useCommand()
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(room.name)
  const [hours, setHours] = useState(() => Object.fromEntries(Object.keys(DAYS).map((d) => [d, room.hours?.[d] || null])))
  const setDay = (d, v) => setHours({ ...hours, [d]: v })
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{room.name}</h3>
        {!edit && <Button size="sm" variant="secondary" onClick={() => setEdit(true)}>Editar horario</Button>}
      </div>
      {!edit ? (
        <ul className="mt-2 grid grid-cols-2 gap-x-4 text-sm">
          {Object.entries(DAYS).map(([d, label]) => <li key={d} className="flex justify-between py-0.5"><span className="text-tinta/70">{label}</span><span className="num">{room.hours?.[d] ? `${hhmm(room.hours[d][0])} a ${hhmm(room.hours[d][1])}` : 'Cerrado'}</span></li>)}
        </ul>
      ) : (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'room.save', entityId: room.id, expectedRev: room.rev, data: { name, hours } })) setEdit(false) }}>
          <ErrorBox error={cmd.error} onRefresh={() => { cmd.reset(); setEdit(false) }} />
          <Field label="Nombre" error={cmd.error?.fields?.name}>{(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          {Object.entries(DAYS).map(([d, label]) => (
            <div key={d} className="grid grid-cols-[90px_auto_1fr_1fr] items-center gap-2 text-sm">
              <span>{label}</span>
              <label className="flex items-center gap-1"><input type="checkbox" className="accent-verde" checked={!!hours[d]} onChange={(e) => setDay(d, e.target.checked ? [540, 1200] : null)} />Abre</label>
              <select className="input py-1" disabled={!hours[d]} value={hours[d]?.[0] ?? 540} onChange={(e) => setDay(d, [Number(e.target.value), hours[d][1]])} aria-label={`${label} desde`}>{TIMES.map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}</select>
              <select className="input py-1" disabled={!hours[d]} value={hours[d]?.[1] ?? 1200} onChange={(e) => setDay(d, [hours[d][0], Number(e.target.value)])} aria-label={`${label} hasta`}>{TIMES.map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}</select>
            </div>
          ))}
          <p className="text-xs text-tinta/60">Domingo cerrado. No se puede cerrar un horario donde ya hay turnos futuros: reprogramalos primero.</p>
          <div className="flex gap-2"><Button type="submit" size="sm" disabled={cmd.pending}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Cancelar</Button></div>
        </form>
      )}
    </Card>
  )
}
