import { useEffect, useMemo, useState } from 'react'
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Icon, PageTitle, cx } from '../../ui/components.jsx'
import { useCommand, useCopy, useDb, useNow, useUser } from '../../ui/hooks.js'
import { freeSlots, listRequests, requestCounts } from '../../db/queries.js'
import { SEASONS, SERVICE_LINES, TIME_SLOTS, LEVELS } from '../../engine/catalog.js'
import { formatPhone, whatsappLink } from '../../engine/phone.js'
import { addDays, formatAge, formatDate, formatDateTime, formatDuration, formatTime, startOfDay } from '../../engine/clock.js'
import { isRequestOverdue, responseTimeMs, priceAt } from '../../engine/rules.js'
import { formatARS } from '../../engine/money.js'

const FILTERS = ['Pendientes', 'Nueva', 'Vencida', 'Contactada', 'Agendada', 'Descartada', 'Todas']

export default function Solicitudes() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const rows = listRequests(db, user, now)
  const counts = requestCounts(rows)
  const [filter, setFilter] = useState('Pendientes')
  const [selectedId, setSelectedId] = useState(null)
  const visible = rows.filter((r) =>
    filter === 'Todas' ? true : filter === 'Pendientes' ? ['Nueva', 'Vencida', 'Contactada'].includes(r.displayStatus) : r.displayStatus === filter)
  const selected = rows.find((r) => r.id === selectedId) || null

  return (
    <>
      <PageTitle title="Solicitudes" sub="Ordenadas por antigüedad: la más vieja primero. Prometemos respuesta dentro de las 24 horas." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filtrar solicitudes">
        {FILTERS.map((f) => {
          const n = f === 'Todas' ? rows.length : f === 'Pendientes' ? counts.Nueva + counts.Vencida + counts.Contactada : counts[f]
          return (
            <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={cx('shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold',
                filter === f ? 'border-azul bg-azul text-white' : f === 'Vencida' && n ? 'border-rojo/40 bg-rojo-50 text-rojo-700' : 'border-azul/15 bg-white text-azul')}>
              {f} <span className="num opacity-80">{n}</span>
            </button>
          )
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className={cx(selected && 'hidden lg:block')}>
          {visible.length === 0 ? <Empty title="Nada por acá">No hay solicitudes en este estado.</Empty> : (
            <ul className="space-y-2">
              {visible.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setSelectedId(r.id)} aria-current={r.id === selectedId}
                    className={cx('card w-full p-4 text-left transition hover:border-verde', r.id === selectedId && 'border-verde ring-2 ring-verde/20', r.displayStatus === 'Vencida' && 'border-l-4 border-l-rojo')}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{r.name}</span>
                      <Badge status={r.displayStatus}>{r.displayStatus}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-verde">{SERVICE_LINES[r.serviceLine] || 'Consulta'}</p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-tinta/75">{r.sport} · {r.message}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-tinta/60">
                      <span>{formatAge(r.createdAt, now)}</span>
                      <span>{r.modality === 'online' ? 'Online' : 'Presencial'}</span>
                      {['Nueva'].includes(r.displayStatus) && <span className="font-semibold text-azul">Vence en {formatDuration(r.dueInMs)}</span>}
                      {r.displayStatus === 'Vencida' && <span className="font-semibold text-rojo">Vencida hace {formatDuration(-r.dueInMs)}</span>}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={cx(!selected && 'hidden lg:block')}>
          {selected
            ? <Detail key={selected.id} req={selected} now={now} onBack={() => setSelectedId(null)} />
            : <Empty title="Elegí una solicitud">Vas a ver los datos, el texto para responder por WhatsApp y las acciones.</Empty>}
        </div>
      </div>
    </>
  )
}

function Detail({ req, now, onBack }) {
  const [mode, setMode] = useState(null) // contact | convert | discard
  const [baseRev, setBaseRev] = useState(req.rev) // revisión con la que se abrió el panel
  const open = ['Nueva', 'Vencida', 'Contactada'].includes(req.displayStatus)
  const rt = responseTimeMs(req)
  const changedElsewhere = req.rev !== baseRev

  return (
    <Card className="lg:sticky lg:top-6">
      <button type="button" onClick={onBack} className="mb-3 text-sm font-semibold text-verde lg:hidden">← Volver al listado</button>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">{req.name}</h2>
          <p className="text-sm text-tinta/70">Recibida {formatDateTime(req.createdAt)} ({formatAge(req.createdAt, now)})</p>
        </div>
        <Badge status={req.displayStatus}>{req.displayStatus}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-tinta/60">Celular</dt><dd className="num font-medium">{formatPhone(req.phone)}</dd></div>
        <div><dt className="text-tinta/60">Prestación</dt><dd className="font-medium">{SERVICE_LINES[req.serviceLine] || '—'}</dd></div>
        <div><dt className="text-tinta/60">Modalidad</dt><dd className="font-medium">{req.modality === 'online' ? 'Online' : 'Presencial'}</dd></div>
        <div><dt className="text-tinta/60">Franja preferida</dt><dd className="font-medium">{TIME_SLOTS[req.timeSlot] || '—'}</dd></div>
        <div><dt className="text-tinta/60">Deporte</dt><dd className="font-medium">{req.sport}</dd></div>
        <div><dt className="text-tinta/60">Respuesta</dt><dd className="font-medium">{rt === null ? 'Sin responder' : <>{formatDuration(rt)} {isRequestOverdue(req, now) && <span className="font-semibold text-rojo">(fuera de plazo)</span>}</>}</dd></div>
      </dl>
      <p className="mt-3 rounded-xl bg-niebla p-3 text-sm">«{req.message}»</p>
      {req.contactNote && <p className="mt-2 text-sm"><span className="font-semibold">Nota:</span> {req.contactNote}</p>}
      {req.discardReason && <p className="mt-2 text-sm"><span className="font-semibold">Motivo de descarte:</span> {req.discardReason}</p>}
      {req.displayStatus === 'Vencida' && <div className="mt-3"><Alert tone="error">Superó las 24 h sin respuesta. Se puede seguir atendiendo y quedará registrada como respondida fuera de plazo.</Alert></div>}
      {changedElsewhere && (
        <div className="mt-3">
          <Alert tone="warning" title="Esta solicitud cambió desde que la abriste" action={<Button size="sm" variant="secondary" onClick={() => { setBaseRev(req.rev); setMode(null) }}>Actualizar datos</Button>}>
            Ahora está «{req.displayStatus}». Actualizá antes de seguir.
          </Alert>
        </div>
      )}

      <WhatsAppBox req={req} />

      {open && (
        <div className="mt-5 border-t border-azul/10 pt-4">
          <div className="flex flex-wrap gap-2">
            <Button variant={mode === 'convert' ? 'dark' : 'primary'} onClick={() => setMode('convert')}>Convertir en paciente y dar turno</Button>
            {req.status === 'Nueva' && <Button variant="secondary" onClick={() => setMode('contact')}>Marcar contactada</Button>}
            <Button variant="danger" onClick={() => setMode('discard')}>Descartar</Button>
          </div>
          <div className="mt-4">
            {mode === 'contact' && <ContactForm req={req} baseRev={baseRev} onRefresh={() => setBaseRev(req.rev)} onDone={() => setMode(null)} />}
            {mode === 'discard' && <DiscardForm req={req} baseRev={baseRev} onRefresh={() => setBaseRev(req.rev)} onDone={() => setMode(null)} />}
            {mode === 'convert' && <ConvertForm req={req} baseRev={baseRev} now={now} onRefresh={() => setBaseRev(req.rev)} />}
          </div>
        </div>
      )}
      {req.status === 'Agendada' && req.patientId && <div className="mt-4"><Alert tone="success">Convertida en paciente con la primera consulta reservada.</Alert></div>}
    </Card>
  )
}

function WhatsAppBox({ req }) {
  const { copied, copy } = useCopy()
  const first = req.name.split(' ')[0]
  const slot = TIME_SLOTS[req.timeSlot]
  const text = `¡Hola ${first}! Te escribimos de Pulso Nutrición Deportiva por tu consulta sobre ${req.sport.toLowerCase()}. ` +
    `Para empezar te proponemos una primera consulta de 60 minutos${req.modality === 'online' ? ' por videollamada' : ''}, con historia, mediciones y diseño de tu plan. ` +
    (slot ? `Tenemos lugar en la franja que elegiste (${slot.toLowerCase()}). ¿Qué día te queda mejor?` : '¿Qué días y horarios te quedan cómodos?')
  const wa = whatsappLink(req.phone, text)
  return (
    <details className="mt-4 rounded-xl border border-azul/10 p-3">
      <summary className="cursor-pointer text-sm font-semibold text-azul">Texto para responder por WhatsApp</summary>
      <p className="mt-2 rounded-lg bg-niebla p-3 text-sm">{text}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => copy(text)}><Icon name="copy" className="h-4 w-4" />{copied ? 'Copiado' : 'Copiar texto'}</Button>
        {wa && <Button size="sm" variant="secondary" href={wa} target="_blank" rel="noreferrer"><Icon name="whatsapp" className="h-4 w-4" />Abrir WhatsApp</Button>}
      </div>
      <p className="mt-2 text-xs text-tinta/60">El envío es manual: el sistema no manda mensajes. Después marcá la solicitud como contactada.</p>
    </details>
  )
}

function ContactForm({ req, baseRev, onDone, onRefresh }) {
  const [note, setNote] = useState('')
  const cmd = useCommand()
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'request.contact', entityId: req.id, expectedRev: baseRev, data: { note } })) onDone() }}>
      <ErrorBox error={cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <Field label="Nota (opcional)">{(p) => <input {...p} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: le pasé horarios, confirma mañana" />}</Field>
      <Button type="submit" disabled={cmd.pending}>Guardar como contactada</Button>
    </form>
  )
}

function DiscardForm({ req, baseRev, onDone, onRefresh }) {
  const [reason, setReason] = useState('')
  const cmd = useCommand()
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (cmd.run({ type: 'request.discard', entityId: req.id, expectedRev: baseRev, data: { reason } })) onDone() }}>
      <ErrorBox error={cmd.error?.code === 'VALIDATION' ? null : cmd.error} onRefresh={() => { onRefresh(); cmd.reset() }} />
      <Field label="Motivo" error={cmd.error?.fields?.reason}>{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: duplicada, busca otro servicio" />}</Field>
      <Button type="submit" variant="danger" disabled={cmd.pending}>Descartar solicitud</Button>
    </form>
  )
}

/** Primera consulta sugerida según la prestación que pidió (un paciente nuevo siempre empieza por la primera). */
function suggestedService(req) {
  if (req.modality === 'online' || req.serviceLine === 'online') return 's-prim-onl'
  return req.serviceLine === 'clinica' ? 's-prim-cli' : 's-prim-dep'
}

function ConvertForm({ req, baseRev, now, onRefresh }) {
  const db = useDb()
  const cmd = useCommand()
  const [p, setP] = useState({ name: req.name, phone: req.phone, sport: req.sport, objective: req.message.slice(0, 200), season: '', level: '', professionalId: '', onlineOnly: req.modality === 'online', city: '' })
  const [serviceId, setServiceId] = useState(suggestedService(req))
  const [day, setDay] = useState(null)
  const [start, setStart] = useState(null)
  const [videoLink, setVideoLink] = useState('')
  const set = (k) => (e) => setP({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const err = cmd.error?.fields || {}
  const firstServices = db.services.filter((s) => s.kind === 'primera')
  const service = db.services.find((s) => s.id === serviceId)

  const days = useMemo(() => {
    const out = []
    for (let i = 0, d = startOfDay(now); out.length < 12 && i < 20; i++, d = addDays(startOfDay(now), i)) if (new Date(d).getDay() !== 0) out.push(d)
    return out
  }, [now])
  const slots = day && p.professionalId ? freeSlots(db, { serviceId, professionalId: p.professionalId, dayMs: day, nowMs: now }) : []
  useEffect(() => { if (start && !slots.includes(start)) setStart(null) }, [slots.join(','), start]) // eslint-disable-line react-hooks/exhaustive-deps
  const price = priceAt(db.prices, serviceId, now)

  function submit(e) {
    e.preventDefault()
    cmd.run({
      type: 'request.convert', entityId: req.id, expectedRev: baseRev,
      data: { patient: { ...p, season: p.season || null, level: p.level || null }, appointment: start ? { serviceId, start: new Date(start).toISOString(), videoLink } : null },
    })
  }

  if (cmd.result) {
    return <Alert tone="success" title="Listo: paciente creado">{cmd.result.appointmentId ? 'La primera consulta quedó reservada y la solicitud pasó a Agendada.' : 'La solicitud quedó como Contactada. Podés darle turno desde la agenda.'}</Alert>
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorBox error={cmd.error && cmd.error.code !== 'VALIDATION' ? cmd.error : null} onRefresh={() => { onRefresh(); cmd.reset() }} />
      {cmd.error?.code === 'VALIDATION' && <Alert tone="error" title="Revisá los campos marcados">Lo que escribiste quedó en el formulario.</Alert>}
      <fieldset className="min-w-0 space-y-3">
        <legend className="font-titulo font-bold text-azul">1. Datos del paciente</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre y apellido" error={err.name}>{(a) => <input {...a} className="input" value={p.name} onChange={set('name')} />}</Field>
          <Field label="Celular" error={err.phone}>{(a) => <input {...a} className="input" value={p.phone} onChange={set('phone')} />}</Field>
          <Field label="Deporte" error={err.sport}>{(a) => <input {...a} className="input" value={p.sport} onChange={set('sport')} />}</Field>
          <Field label="Período de temporada" error={err.season}>{(a) => (
            <select {...a} className="input" value={p.season} onChange={set('season')}>
              <option value="">Sin período (consulta clínica)</option>
              {Object.entries(SEASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}</Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Objetivo" error={err.objective}>{(a) => <input {...a} className="input" value={p.objective} onChange={set('objective')} />}</Field>
          <Field label="Nivel" error={err.level}>{(a) => (
            <select {...a} className="input" value={p.level} onChange={set('level')}>
              <option value="">Sin definir</option>
              {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}</Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-verde" checked={p.onlineOnly} onChange={set('onlineOnly')} /> Se atiende solo online (vive en otra provincia)</label>
      </fieldset>

      <fieldset className="min-w-0 space-y-3">
        <legend className="font-titulo font-bold text-azul">2. Profesional y primera consulta</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Profesional asignado" error={err.professionalId}>{(a) => (
            <select {...a} className="input" value={p.professionalId} onChange={(e) => { setP({ ...p, professionalId: e.target.value }); setStart(null) }}>
              <option value="">Elegí un profesional</option>
              {db.professionals.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.focus}</option>)}
            </select>
          )}</Field>
          <Field label="Prestación" hint={price ? `${service?.duration} min · ${formatARS(price.amount)} (se congela al agendar)` : null}>{(a) => (
            <select {...a} className="input" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setStart(null) }}>
              {firstServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}</Field>
        </div>
        <div>
          <p className="label">Día</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => (
              <button key={d} type="button" onClick={() => { setDay(d); setStart(null) }} aria-pressed={day === d}
                className={cx('shrink-0 rounded-xl border px-3 py-2 text-sm font-medium', day === d ? 'border-verde bg-verde text-white' : 'border-azul/15 bg-white')}>
                {formatDate(d)}
              </button>
            ))}
          </div>
        </div>
        {day && (
          <div>
            <p className="label">Horario</p>
            {!p.professionalId ? <p className="text-sm text-tinta/70">Elegí primero el profesional.</p>
              : slots.length === 0 ? <p className="text-sm text-tinta/70">No quedan horarios libres ese día. Probá con otro.</p>
                : (
                  <div className="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
                    {slots.map((s) => (
                      <button key={s} type="button" onClick={() => setStart(s)} aria-pressed={start === s}
                        className={cx('num rounded-lg border px-2 py-1.5 text-sm', start === s ? 'border-verde bg-verde text-white' : 'border-azul/15 bg-white hover:border-verde')}>
                        {formatTime(s)}
                      </button>
                    ))}
                  </div>
                )}
          </div>
        )}
        {service?.modality === 'online' && (
          <Field label="Enlace de videollamada (opcional)" hint="Pegalo a mano: el sistema no crea videollamadas.">{(a) => <input {...a} className="input" value={videoLink} onChange={(e) => setVideoLink(e.target.value)} placeholder="https://…" />}</Field>
        )}
        {!start && <p className="text-xs text-tinta/60">Si no elegís horario, se crea el paciente y la solicitud queda como Contactada.</p>}
      </fieldset>
      <Button type="submit" size="lg" className="w-full" disabled={cmd.pending}>
        {start ? `Crear paciente y reservar ${formatDate(start)} ${formatTime(start)}` : 'Crear paciente sin turno'}
      </Button>
      <p className="text-xs text-tinta/60">Se guarda todo junto: si el horario se ocupa justo antes, no se crea nada y te avisamos.</p>
    </form>
  )
}
