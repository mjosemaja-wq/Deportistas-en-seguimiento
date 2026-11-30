import { useEffect, useMemo, useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Icon, PageTitle, cx } from '../../ui/components.jsx'
import { useCommand, useCopy, useDb, useNow, useUser } from '../../ui/hooks.js'
import { agendaData, appointmentDetail, freeSlots, listPatients } from '../../db/queries.js'
import { professionalIdOf } from '../../db/policies.js'
import { METHODS } from '../../db/handlers.agenda.js'
import { addDays, startOfDay, formatDate, formatDateLong, formatTime, formatDuration, toMs, MIN, HOUR } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'
import { whatsappLink } from '../../engine/phone.js'
import { downloadAppointmentIcs, reminderText } from '../../ui/download.js'

const PX = 1.1 // píxeles por minuto
const DAY_FROM = 9 * 60
const DAY_TO = 20 * 60
const FRONT = ['recepcion', 'direccion']

const STATUS_STYLE = {
  Reservado: 'border-azul/40 bg-azul-50 text-azul',
  Confirmado: 'border-verde bg-verde text-white',
  Atendido: 'border-verde/40 bg-verde-50 text-verde-800',
  Ausente: 'border-rojo/50 bg-rojo-50 text-rojo-700',
  Cancelado: 'border-gray-300 bg-gray-100 text-gray-500 line-through',
}

const mondayOf = (ms) => { const d = new Date(startOfDay(ms)); return addDays(d.getTime(), -((d.getDay() + 6) % 7)) }
const minOfDay = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes() }

export default function Agenda() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const myPro = professionalIdOf(db, user)
  const [view, setView] = useState('dia')
  const [mode, setMode] = useState('profesional')
  const [date, setDate] = useState(startOfDay(now))
  const [resourceId, setResourceId] = useState(myPro || 'pro-1')
  const [selected, setSelected] = useState(null) // { type: 'appt' | 'block', id }
  const [panel, setPanel] = useState(null) // 'new' | 'block'

  const resources = mode === 'profesional'
    ? db.professionals.map((p) => ({ id: p.id, name: p.name, kind: 'pro' }))
    : [...db.rooms.map((r) => ({ id: r.id, name: r.name, kind: 'room', room: r })), { id: 'online', name: 'Online', kind: 'online' }]
  const resource = resources.find((r) => r.id === resourceId) || resources[0]

  const from = view === 'dia' ? date : mondayOf(date)
  const days = view === 'dia' ? [date] : [0, 1, 2, 3, 4, 5].map((i) => addDays(from, i))
  const to = addDays(days[days.length - 1], 1)
  const data = agendaData(db, user, { from, to, nowMs: now })

  const columns = view === 'dia'
    ? resources.map((r) => ({ key: r.id, title: r.name, day: date, res: r }))
    : days.map((d) => ({ key: String(d), title: formatDate(d), day: d, res: resource }))

  const itemsFor = (col) => {
    const dayStart = col.day
    const dayEnd = addDays(dayStart, 1)
    const inDay = (x) => toMs(x.start) >= dayStart && toMs(x.start) < dayEnd
    const r = col.res
    const appts = data.appointments.filter((a) => inDay(a) && (r.kind === 'pro' ? a.professionalId === r.id : r.kind === 'online' ? a.modality === 'online' : a.roomId === r.id))
    const blocks = data.blocks.filter((b) => inDay(b) && (r.kind === 'pro' ? b.professionalId === r.id : r.kind === 'room' ? b.roomId === r.id : false))
    return { appts, blocks }
  }

  const shift = (n) => setDate(addDays(date, view === 'dia' ? n : n * 7))
  const pick = (type, id) => { setSelected({ type, id }); setPanel(null) }

  return (
    <>
      <PageTitle title="Agenda" sub={view === 'dia' ? formatDateLong(date) : `Semana del ${formatDate(from)} al ${formatDate(addDays(from, 5))}`}
        actions={<>
          {(FRONT.includes(user.role) || user.role === 'profesional') && <Button onClick={() => { setPanel('new'); setSelected(null) }}><Icon name="calendar" className="h-4 w-4" />Nuevo turno</Button>}
          <Button variant="secondary" onClick={() => { setPanel('block'); setSelected(null) }}>Bloquear horario</Button>
        </>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={view} onChange={setView} options={[['dia', 'Día'], ['semana', 'Semana']]} label="Vista" />
        <Segmented value={mode} onChange={(m) => { setMode(m); setResourceId(m === 'profesional' ? (myPro || 'pro-1') : 'room-1') }} options={[['profesional', 'Por profesional'], ['consultorio', 'Por consultorio']]} label="Agrupar" />
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" onClick={() => shift(-1)} aria-label="Anterior">‹</Button>
          <Button size="sm" variant="secondary" onClick={() => setDate(startOfDay(now))}>Hoy</Button>
          <Button size="sm" variant="secondary" onClick={() => shift(1)} aria-label="Siguiente">›</Button>
        </div>
        <label className="text-sm">
          <span className="sr-only">Ir a la fecha</span>
          <input type="date" className="input py-1.5" value={new Date(date - new Date(date).getTimezoneOffset() * 60000).toISOString().slice(0, 10)}
            onChange={(e) => e.target.value && setDate(startOfDay(new Date(`${e.target.value}T12:00:00`).getTime()))} />
        </label>
        {view === 'semana' && (
          <label className="text-sm">
            <span className="sr-only">{mode === 'profesional' ? 'Profesional' : 'Consultorio'}</span>
            <select className="input py-1.5" value={resource.id} onChange={(e) => setResourceId(e.target.value)}>
              {resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="overflow-x-auto">
            <div className="flex" style={{ minWidth: 70 + columns.length * 150 }}>
              <div className="w-14 shrink-0 border-r border-azul/10">
                <div className="h-10 border-b border-azul/10" />
                <div className="relative" style={{ height: (DAY_TO - DAY_FROM) * PX }}>
                  {Array.from({ length: (DAY_TO - DAY_FROM) / 60 + 1 }, (_, i) => (
                    <span key={i} className="num absolute right-1 -translate-y-1/2 text-[11px] text-tinta/50" style={{ top: i * 60 * PX }}>{9 + i}:00</span>
                  ))}
                </div>
              </div>
              {columns.map((col) => {
                const { appts, blocks } = itemsFor(col)
                const sat = new Date(col.day).getDay() === 6
                const roomClosed = col.res.kind === 'room' && !(col.res.room.hours || {})[new Date(col.day).getDay()]
                const isToday = startOfDay(now) === col.day
                return (
                  <div key={col.key} className="min-w-0 flex-1 border-r border-azul/10 last:border-r-0">
                    <div className={cx('flex h-10 items-center justify-center border-b border-azul/10 px-2 text-center text-xs font-semibold', isToday && view === 'semana' ? 'bg-verde text-white' : 'text-azul')}>
                      <span className="truncate">{col.title}</span>
                    </div>
                    <div className="relative" style={{ height: (DAY_TO - DAY_FROM) * PX }}>
                      {Array.from({ length: (DAY_TO - DAY_FROM) / 30 }, (_, i) => (
                        <div key={i} className={cx('absolute inset-x-0 border-t', i % 2 ? 'border-dashed border-azul/5' : 'border-azul/10')} style={{ top: i * 30 * PX }} />
                      ))}
                      {(sat || roomClosed) && (
                        <div className="absolute inset-x-0 bg-[repeating-linear-gradient(45deg,#E4EDF2,#E4EDF2_6px,#fff_6px,#fff_12px)] text-center text-[11px] text-tinta/50"
                          style={{ top: roomClosed ? 0 : (13 * 60 - DAY_FROM) * PX, bottom: 0 }}><span className="mt-2 inline-block rounded bg-white px-1">Cerrado</span></div>
                      )}
                      {isToday && minOfDay(now) >= DAY_FROM && minOfDay(now) <= DAY_TO && (
                        <div className="absolute inset-x-0 z-10 border-t-2 border-ambar" style={{ top: (minOfDay(now) - DAY_FROM) * PX }} aria-hidden="true" />
                      )}
                      {blocks.map((b) => (
                        <button key={b.id} type="button" onClick={() => pick('block', b.id)}
                          className={cx('absolute inset-x-1 overflow-hidden rounded-md border border-dashed border-tinta/30 bg-[repeating-linear-gradient(135deg,#f1f5f9,#f1f5f9_5px,#e2e8f0_5px,#e2e8f0_10px)] px-1.5 py-0.5 text-left text-[11px] text-tinta/80',
                            selected?.id === b.id && 'ring-2 ring-ambar')}
                          style={{ top: (minOfDay(toMs(b.start)) - DAY_FROM) * PX, height: Math.max(18, (toMs(b.end) - toMs(b.start)) / MIN * PX - 2) }}>
                          <span className="font-semibold">Bloqueado</span> · {b.reason}
                        </button>
                      ))}
                      {appts.map((a) => (
                        <button key={a.id} type="button" onClick={() => a.visible && pick('appt', a.id)} disabled={!a.visible}
                          className={cx('absolute inset-x-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm',
                            STATUS_STYLE[a.status] || STATUS_STYLE.Reservado, !a.visible && 'cursor-default opacity-70', selected?.id === a.id && 'ring-2 ring-ambar')}
                          style={{ top: (minOfDay(toMs(a.start)) - DAY_FROM) * PX, height: Math.max(18, a.duration * PX - 2) }}
                          aria-label={`${formatTime(a.start)} ${a.patientName}, ${a.serviceName}, ${a.status}`}>
                          <span className="num font-semibold">{formatTime(a.start)}</span> {a.patientName}
                          {a.duration >= 30 && <span className="block truncate opacity-80">{a.serviceName}{view === 'dia' && mode === 'consultorio' ? ` · ${a.professionalName.replace(/^(Dra\.|Lic\.)\s/, '')}` : ''}</span>}
                          {a.modality === 'online' && <Icon name="video" className="absolute right-1 top-1 h-3 w-3" />}
                          {a.depositPending && ['Reservado', 'Confirmado'].includes(a.status) && <span className="absolute bottom-0.5 right-1 rounded bg-ambar px-1 text-[9px] font-bold text-tinta">SEÑA</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          <Legend />
        </Card>

        <div className="space-y-4">
          {panel === 'new' && <NewAppointment date={date} now={now} onDone={(id) => { setPanel(null); if (id) pick('appt', id) }} />}
          {panel === 'block' && <NewBlock date={date} now={now} defaultTarget={mode === 'consultorio' ? 'room' : 'professional'} defaultResource={resource.kind === 'online' ? 'room-1' : resource.id} onDone={() => setPanel(null)} />}
          {!panel && selected?.type === 'appt' && <AppointmentPanel id={selected.id} now={now} onSelect={(id) => pick('appt', id)} onClose={() => setSelected(null)} />}
          {!panel && selected?.type === 'block' && <BlockPanel id={selected.id} onClose={() => setSelected(null)} />}
          {!panel && !selected && <Empty title="Elegí un turno o un bloqueo">Vas a ver el detalle y las acciones: confirmar, seña, atendido, ausente, cancelar, reprogramar y recordatorio.</Empty>}
        </div>
      </div>
    </>
  )
}

function Segmented({ value, onChange, options, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl border border-azul/15 bg-white p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold', value === v ? 'bg-azul text-white' : 'text-azul hover:bg-azul-50')}>{l}</button>
      ))}
    </div>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-2 border-t border-azul/10 px-4 py-2 text-[11px]">
      {['Reservado', 'Confirmado', 'Atendido', 'Ausente'].map((s) => <span key={s} className={cx('rounded border px-1.5', STATUS_STYLE[s])}>{s}</span>)}
      <span className="rounded border border-dashed border-tinta/30 bg-gray-100 px-1.5">Bloqueado</span>
      <span className="rounded bg-ambar px-1.5 font-bold">SEÑA</span><span className="text-tinta/60">= falta seña para confirmar</span>
    </div>
  )
}

/* ───────────── Detalle del turno ───────────── */

function AppointmentPanel({ id, now, onSelect, onClose }) {
  const db = useDb()
  const user = useUser()
  const a = appointmentDetail(db, user, id, now)
  const [action, setAction] = useState(null)
  const [baseRev, setBaseRev] = useState(a?.rev)
  const [syncRev, setSyncRev] = useState(false)
  const { copied, copy } = useCopy()
  // Después de una acción propia, la revisión nueva es la de partida (no es un cambio ajeno).
  useEffect(() => { if (syncRev && a) { setBaseRev(a.rev); setSyncRev(false) } }, [syncRev, a?.rev]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return <Empty title="Turno no disponible">Puede que lo haya cambiado otra sesión.</Empty>
  const front = FRONT.includes(user.role)
  const ownPro = user.role === 'profesional' && a.professionalId === professionalIdOf(db, user)
  const future = toMs(a.start) > now
  const active = ['Reservado', 'Confirmado'].includes(a.status)
  const changed = a.rev !== baseRev
  const text = reminderText(a, a.depositPending ? `Para confirmarlo necesitamos una seña de ${formatARS(a.depositAmount)}.` : '')
  const wa = whatsappLink(a.patientPhone, text)
  const refresh = () => { setBaseRev(a.rev); setAction(null) }
  const done = () => { setAction(null); setSyncRev(true) }

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="num text-sm font-semibold text-verde">{formatDateLong(a.start)} · {formatTime(a.start)} a {formatTime(a.end)}</p>
          <h2 className="mt-1 text-xl font-bold">{a.patientName}</h2>
          <p className="text-sm text-tinta/70">{a.serviceName} · {a.professionalName} · {a.roomName}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-tinta/60 hover:bg-niebla" aria-label="Cerrar detalle"><Icon name="close" /></button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge status={a.status}>{a.status}</Badge>
        <Badge>{formatARS(a.price)} congelado</Badge>
        {a.depositPending && active && <Badge className="border-ambar bg-ambar text-tinta">Falta seña {formatARS(a.depositAmount)}</Badge>}
        {a.depositMovementId && <Badge status="Agendada">Seña registrada</Badge>}
        {front && a.pending > 0 && <Badge status="Ausente">Pendiente {formatARS(a.pending)}</Badge>}
      </div>
      {a.cancelReason && <p className="mt-2 text-sm"><span className="font-semibold">Motivo:</span> {a.cancelReason}</p>}
      {a.rescheduledFrom && <p className="mt-2 text-xs text-tinta/60">Reprogramado desde otro turno.</p>}
      {a.modality === 'online' && a.videoLink && <p className="mt-2 text-sm">Videollamada: <a className="font-semibold text-verde underline" href={a.videoLink} target="_blank" rel="noreferrer">{a.videoLink}</a></p>}
      {changed && <div className="mt-3"><Alert tone="warning" title="El turno cambió mientras lo mirabas" action={<Button size="sm" variant="secondary" onClick={refresh}>Actualizar datos</Button>}>Ahora está «{a.status}».</Alert></div>}

      <div className="mt-4 flex flex-wrap gap-2">
        {front && active && future && a.status === 'Reservado' && <Button size="sm" onClick={() => setAction('confirm')}>Confirmar</Button>}
        {front && active && a.depositPending && <Button size="sm" variant="accent" onClick={() => setAction('deposit')}>Registrar seña</Button>}
        {(front || ownPro) && active && !future && <Button size="sm" onClick={() => setAction('attend')}>Atendido</Button>}
        {(front || ownPro) && active && !future && <Button size="sm" variant="danger" onClick={() => setAction('noshow')}>Ausente</Button>}
        {front && active && future && <Button size="sm" variant="secondary" onClick={() => setAction('reschedule')}>Reprogramar</Button>}
        {front && active && future && <Button size="sm" variant="danger" onClick={() => setAction('cancel')}>Cancelar</Button>}
        {front && a.pending > 0 && <Button size="sm" variant="dark" to={`/equipo/cuenta/${a.patientId}`}>Cobrar</Button>}
      </div>

      <div className="mt-4">
        {action === 'confirm' && <SimpleAction a={a} baseRev={baseRev} type="appointment.confirm" label="Confirmar turno" text="El turno pasa a Confirmado." onRefresh={refresh} onDone={done} onBack={() => setAction(null)} />}
        {action === 'attend' && <SimpleAction a={a} baseRev={baseRev} type="appointment.attend" label="Registrar como atendido" text={`Se genera el cargo de la prestación por ${formatARS(a.price)}.`} onRefresh={refresh} onDone={done} onBack={() => setAction(null)} />}
        {action === 'noshow' && <SimpleAction a={a} baseRev={baseRev} type="appointment.no_show" danger label="Sí, registrar ausencia" text={`Se genera un cargo por ausencia de ${formatARS(Math.round(a.price / 2))} (50 %). Con dos ausencias seguidas, el próximo turno exige seña.`} onRefresh={refresh} onDone={done} onBack={() => setAction(null)} />}
        {action === 'deposit' && <DepositAction a={a} baseRev={baseRev} onRefresh={refresh} onDone={done} onBack={() => setAction(null)} />}
        {action === 'cancel' && <CancelAction a={a} baseRev={baseRev} now={now} onRefresh={refresh} onDone={done} onBack={() => setAction(null)} />}
        {action === 'reschedule' && <RescheduleAction a={a} baseRev={baseRev} now={now} onRefresh={refresh} onDone={(newId) => { if (newId) onSelect(newId); else setAction(null) }} />}
      </div>

      <div className="mt-4 border-t border-azul/10 pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Recordatorio</p>
        <p className="mt-1 rounded-lg bg-niebla p-2 text-xs">{text}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => copy(text)}><Icon name="copy" className="h-4 w-4" />{copied ? 'Copiado' : 'Copiar texto'}</Button>
          {wa && <Button size="sm" variant="secondary" href={wa} target="_blank" rel="noreferrer"><Icon name="whatsapp" className="h-4 w-4" />WhatsApp</Button>}
          <Button size="sm" variant="secondary" onClick={() => downloadAppointmentIcs(a)}><Icon name="calendar" className="h-4 w-4" />Descargar .ics</Button>
        </div>
        <p className="mt-1 text-[11px] text-tinta/60">El envío es manual: el sistema no manda mensajes.</p>
      </div>
    </Card>
  )
}

function SimpleAction({ a, baseRev, type, label, text, danger, onRefresh, onDone, onBack }) {
  const cmd = useCommand()
  return (
    <div className="space-y-2 rounded-xl border border-azul/10 p-3">
      <ErrorBox error={cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <p className="text-sm">{text}</p>
      <div className="flex gap-2">
        <Button size="sm" variant={danger ? 'danger' : 'primary'} disabled={cmd.pending} onClick={() => { if (cmd.run({ type, entityId: a.id, expectedRev: baseRev })) onDone() }}>{label}</Button>
        <Button size="sm" variant="ghost" onClick={onBack}>Volver</Button>
      </div>
    </div>
  )
}

function DepositAction({ a, baseRev, onRefresh, onDone, onBack }) {
  const cmd = useCommand()
  const [method, setMethod] = useState('Efectivo')
  return (
    <div className="space-y-2 rounded-xl border border-ambar/50 bg-ambar-50 p-3">
      <ErrorBox error={cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <p className="text-sm">Seña del 50 %: <strong className="num">{formatARS(a.depositAmount)}</strong>. Genera recibo y queda a cuenta de la prestación.</p>
      <Field label="Medio de pago">{(p) => <select {...p} className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>}</Field>
      <div className="flex gap-2">
        <Button size="sm" variant="accent" disabled={cmd.pending} onClick={() => { if (cmd.run({ type: 'appointment.deposit', entityId: a.id, expectedRev: baseRev, data: { method } })) onDone() }}>Registrar seña</Button>
        <Button size="sm" variant="ghost" onClick={onBack}>Volver</Button>
      </div>
    </div>
  )
}

function CancelAction({ a, baseRev, now, onRefresh, onDone, onBack }) {
  const cmd = useCommand()
  const [reason, setReason] = useState('')
  const { late, fee } = a.cancelPreview
  const hoursLeft = (toMs(a.start) - now) / HOUR
  return (
    <div className="space-y-2 rounded-xl border border-rojo/30 bg-rojo-50 p-3">
      <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <Alert tone={late ? 'error' : 'info'} title={late ? `Cancelación con cargo: ${formatARS(fee)} (50 %)` : 'Cancelación sin cargo'}>
        Faltan {formatDuration(Math.max(0, toMs(a.start) - now))}. {late ? 'Con menos de 24 horas se genera un cargo del 50 % de la prestación.' : `Con más de 24 horas (${Math.floor(hoursLeft)} h) se libera el bloque sin cargo.`}
      </Alert>
      <Field label="Motivo" error={cmd.error?.fields?.reason}>{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: el paciente avisó que viaja" />}</Field>
      <div className="flex gap-2">
        <Button size="sm" variant="danger" disabled={cmd.pending} onClick={() => { if (cmd.run({ type: 'appointment.cancel', entityId: a.id, expectedRev: baseRev, data: { reason, acceptFee: true } })) onDone() }}>Sí, cancelar turno</Button>
        <Button size="sm" variant="ghost" onClick={onBack}>Volver</Button>
      </div>
    </div>
  )
}

function DayChips({ now, value, onChange }) {
  const days = useMemo(() => {
    const out = []
    for (let i = 0; out.length < 14 && i < 24; i++) { const d = addDays(startOfDay(now), i); if (new Date(d).getDay() !== 0) out.push(d) }
    return out
  }, [now])
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {days.map((d) => (
        <button key={d} type="button" aria-pressed={value === d} onClick={() => onChange(d)}
          className={cx('shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium', value === d ? 'border-verde bg-verde text-white' : 'border-azul/15 bg-white')}>{formatDate(d)}</button>
      ))}
    </div>
  )
}

function SlotPicker({ slots, value, onChange }) {
  if (!slots.length) return <p className="text-sm text-tinta/70">No quedan horarios libres ese día. Probá con otro.</p>
  return (
    <div className="grid max-h-40 grid-cols-4 gap-1.5 overflow-y-auto">
      {slots.map((s) => (
        <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)}
          className={cx('num rounded-md border px-1 py-1 text-xs', value === s ? 'border-verde bg-verde text-white' : 'border-azul/15 bg-white hover:border-verde')}>{formatTime(s)}</button>
      ))}
    </div>
  )
}

function RescheduleAction({ a, baseRev, now, onRefresh, onDone }) {
  const db = useDb()
  const cmd = useCommand()
  const [pro, setPro] = useState(a.professionalId)
  const [day, setDay] = useState(null)
  const [start, setStart] = useState(null)
  const slots = day ? freeSlots(db, { serviceId: a.serviceId, professionalId: pro, dayMs: day, nowMs: now, ignoreId: a.id }) : []
  return (
    <div className="space-y-2 rounded-xl border border-azul/15 p-3">
      <ErrorBox error={cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <p className="text-sm">Se mantiene el precio congelado ({formatARS(a.price)}) y la seña, si la hay.</p>
      <Field label="Profesional">{(p) => <select {...p} className="input" value={pro} onChange={(e) => { setPro(e.target.value); setStart(null) }}>{db.professionals.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
      <DayChips now={now} value={day} onChange={(d) => { setDay(d); setStart(null) }} />
      {day && <SlotPicker slots={slots} value={start} onChange={setStart} />}
      <div className="flex gap-2">
        <Button size="sm" disabled={!start || cmd.pending} onClick={() => { const r = cmd.run({ type: 'appointment.reschedule', entityId: a.id, expectedRev: baseRev, data: { start: new Date(start).toISOString(), professionalId: pro } }); if (r) onDone(r.newAppointmentId) }}>
          {start ? `Reprogramar al ${formatDate(start)} ${formatTime(start)}` : 'Elegí el nuevo horario'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDone(null)}>Volver</Button>
      </div>
    </div>
  )
}

/* ───────────── Nuevo turno ───────────── */

function NewAppointment({ date, now, onDone }) {
  const db = useDb()
  const user = useUser()
  const cmd = useCommand()
  const myPro = professionalIdOf(db, user)
  const patients = listPatients(db, user, now).filter((p) => p.status === 'activo' && (user.role !== 'profesional' || p.professionalId === myPro))
  const [patientId, setPatientId] = useState('')
  const [serviceId, setServiceId] = useState('s-ctrl')
  const [pro, setPro] = useState(myPro || '')
  const [day, setDay] = useState(date >= startOfDay(now) ? date : startOfDay(now))
  const [start, setStart] = useState(null)
  const [videoLink, setVideoLink] = useState('')
  const services = db.services.filter((s) => s.active !== false)
  const service = services.find((s) => s.id === serviceId)
  const slots = pro ? freeSlots(db, { serviceId, professionalId: pro, dayMs: day, nowMs: now }) : []
  const patient = patients.find((p) => p.id === patientId)

  function submit(e) {
    e.preventDefault()
    const r = cmd.run({ type: 'appointment.book', data: { patientId, serviceId, professionalId: pro, start: start ? new Date(start).toISOString() : null, videoLink } })
    if (r) onDone(r.entityId)
  }

  return (
    <Card>
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Nuevo turno</h2><Button size="sm" variant="ghost" onClick={() => onDone(null)}>Cerrar</Button></div>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <ErrorBox error={cmd.error} onRefresh={() => cmd.reset()} />
        <Field label="Paciente">{(p) => (
          <select {...p} className="input" value={patientId} onChange={(e) => { setPatientId(e.target.value); const pt = patients.find((x) => x.id === e.target.value); if (pt && !myPro) setPro(pt.professionalId || '') }}>
            <option value="">Elegí un paciente</option>
            {patients.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.sport}</option>)}
          </select>
        )}</Field>
        {patient?.onlineOnly && <Alert tone="info">Este paciente se atiende solo online.</Alert>}
        <Field label="Prestación" hint={service ? `${service.duration} min · ${service.modality === 'online' ? 'Online' : 'Presencial'}${service.requiresCert ? ' · requiere certificación' : ''}` : null}>{(p) => (
          <select {...p} className="input" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setStart(null) }}>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}</Field>
        {service?.prep && <Alert tone="warning" title="Requiere preparación">{service.prep}</Alert>}
        <Field label="Profesional">{(p) => (
          <select {...p} className="input" value={pro} onChange={(e) => { setPro(e.target.value); setStart(null) }} disabled={user.role === 'profesional'}>
            <option value="">Elegí un profesional</option>
            {db.professionals.map((x) => <option key={x.id} value={x.id}>{x.name}{x.certifications.includes('antropometria') ? ' · antropometría' : ''}</option>)}
          </select>
        )}</Field>
        <div><p className="label">Día</p><DayChips now={now} value={day} onChange={(d) => { setDay(d); setStart(null) }} /></div>
        {pro && <div><p className="label">Horario</p><SlotPicker slots={slots} value={start} onChange={setStart} /></div>}
        {service?.modality === 'online' && <Field label="Enlace de videollamada" hint="Pegalo a mano.">{(p) => <input {...p} className="input" value={videoLink} onChange={(e) => setVideoLink(e.target.value)} placeholder="https://…" />}</Field>}
        <Button type="submit" className="w-full" disabled={!patientId || !start || cmd.pending}>{start ? `Reservar ${formatDate(start)} ${formatTime(start)}` : 'Elegí paciente y horario'}</Button>
        <p className="text-xs text-tinta/60">La base valida primera consulta, certificación, modalidad, superposición y bloqueos. Si algo falla, te explica qué.</p>
      </form>
    </Card>
  )
}

/* ───────────── Bloqueos ───────────── */

const TIMES = Array.from({ length: (DAY_TO - DAY_FROM) / 10 + 1 }, (_, i) => DAY_FROM + i * 10)
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function NewBlock({ date, now, defaultTarget, defaultResource, onDone }) {
  const db = useDb()
  const user = useUser()
  const cmd = useCommand()
  const myPro = professionalIdOf(db, user)
  const [target, setTarget] = useState(user.role === 'profesional' ? 'professional' : defaultTarget)
  const [resourceId, setResourceId] = useState(user.role === 'profesional' ? myPro : defaultResource)
  const [day, setDay] = useState(date >= startOfDay(now) ? date : startOfDay(now))
  const [from, setFrom] = useState(13 * 60)
  const [to, setTo] = useState(14 * 60)
  const [reason, setReason] = useState('')
  const list = target === 'professional' ? db.professionals : db.rooms
  const err = cmd.error?.fields || {}

  function submit(e) {
    e.preventDefault()
    if (cmd.run({ type: 'block.create', data: { target, resourceId, start: new Date(day + from * MIN).toISOString(), end: new Date(day + to * MIN).toISOString(), reason } })) onDone()
  }

  return (
    <Card>
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Bloquear horario</h2><Button size="sm" variant="ghost" onClick={onDone}>Cerrar</Button></div>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} />
        {user.role !== 'profesional' && (
          <div role="group" aria-label="Qué se bloquea" className="grid grid-cols-2 gap-2">
            {[['professional', 'Profesional'], ['room', 'Consultorio']].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={target === v} onClick={() => { setTarget(v); setResourceId(v === 'professional' ? 'pro-1' : 'room-1') }}
                className={cx('rounded-xl border px-3 py-2 text-sm font-semibold', target === v ? 'border-verde bg-verde-50 text-verde-800' : 'border-azul/15 bg-white')}>{l}</button>
            ))}
          </div>
        )}
        <Field label={target === 'professional' ? 'Profesional' : 'Consultorio'}>{(p) => (
          <select {...p} className="input" value={resourceId} onChange={(e) => setResourceId(e.target.value)} disabled={user.role === 'profesional'}>
            {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}</Field>
        <div><p className="label">Día</p><DayChips now={now} value={day} onChange={setDay} /></div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Desde">{(p) => <select {...p} className="input" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{TIMES.slice(0, -1).map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}</select>}</Field>
          <Field label="Hasta" error={err.end}>{(p) => <select {...p} className="input" value={to} onChange={(e) => setTo(Number(e.target.value))}>{TIMES.slice(1).map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}</select>}</Field>
        </div>
        <Field label="Motivo" error={err.reason}>{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: capacitación, mantenimiento" />}</Field>
        <Button type="submit" className="w-full" disabled={cmd.pending}>Bloquear</Button>
      </form>
    </Card>
  )
}

function BlockPanel({ id, onClose }) {
  const db = useDb()
  const cmd = useCommand()
  const [confirm, setConfirm] = useState(false)
  const b = db.blocks.find((x) => x.id === id)
  if (!b || b.liftedAt) return <Empty title="Bloqueo levantado">El horario quedó libre.</Empty>
  const who = b.professionalId ? db.professionals.find((p) => p.id === b.professionalId)?.name : db.rooms.find((r) => r.id === b.roomId)?.name
  return (
    <Card>
      <div className="flex items-start justify-between">
        <div>
          <p className="num text-sm font-semibold text-verde">{formatDateLong(b.start)} · {formatTime(b.start)} a {formatTime(b.end)}</p>
          <h2 className="mt-1 text-xl font-bold">Bloqueado: {who}</h2>
          <p className="text-sm text-tinta/70">Motivo: {b.reason}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-tinta/60 hover:bg-niebla" aria-label="Cerrar detalle"><Icon name="close" /></button>
      </div>
      <div className="mt-4 space-y-2">
        <ErrorBox error={cmd.error} />
        {!confirm ? <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>Levantar bloqueo</Button> : (
          <div className="rounded-xl border border-rojo/30 bg-rojo-50 p-3 text-sm">
            <p>El horario vuelve a quedar disponible para turnos. ¿Seguimos?</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="danger" onClick={() => cmd.run({ type: 'block.lift', entityId: b.id, expectedRev: b.rev })}>Sí, levantar</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Volver</Button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-tinta/60">Los bloqueos no se borran: quedan registrados como levantados.</p>
    </Card>
  )
}
