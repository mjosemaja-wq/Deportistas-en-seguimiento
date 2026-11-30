import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Button, Card, ErrorBox, Field, Icon, cx } from '../../ui/components.jsx'
import { useCommand } from '../../ui/hooks.js'
import { SERVICE_LINES, TIME_SLOTS } from '../../engine/catalog.js'
import { normalizePhone } from '../../engine/phone.js'

const EMPTY = { serviceLine: '', modality: '', timeSlot: '', name: '', phone: '', email: '', sport: '', message: '', consent: false }
const STEPS = ['Prestación', 'Horario', 'Tus datos']
const FIELD_STEP = { serviceLine: 0, modality: 0, timeSlot: 1, name: 2, phone: 2, email: 2, sport: 2, message: 2, consent: 2 }
const LINE_INFO = {
  deportiva: ['run', 'Para deportistas recreativos o competitivos.'],
  clinica: ['clipboard', 'Sobrepeso, diabetes, hipertensión, tiroides y otras condiciones.'],
  antropometria: ['scale', 'Composición corporal con pliegues y perímetros. Solo presencial.'],
  online: ['video', 'Por videollamada, ideal si vivís lejos.'],
}
const forcedModality = (line) => (line === 'online' ? 'online' : line === 'antropometria' ? 'presencial' : null)

/** Validación de cada paso en el navegador, para avisar antes. La base vuelve a validar todo. */
function validateStep(step, f) {
  const e = {}
  if (step === 0) {
    if (!f.serviceLine) e.serviceLine = 'Elegí una prestación.'
    if (!f.modality) e.modality = 'Elegí presencial u online.'
  }
  if (step === 1 && !f.timeSlot) e.timeSlot = 'Elegí una franja horaria.'
  if (step === 2) {
    if (f.name.trim().split(/\s+/).filter((w) => w.length >= 2).length < 2) e.name = 'Escribí tu nombre y apellido.'
    if (!normalizePhone(f.phone)) e.phone = 'El celular tiene que tener 10 dígitos: código de área sin 0 y número sin 15. Ej.: 11 5555 1234.'
    if (!f.sport.trim()) e.sport = 'Contanos qué deporte hacés.'
    if (!f.consent) e.consent = 'Necesitamos tu conformidad para responderte.'
  }
  return e
}

export default function Solicitud() {
  const [params] = useSearchParams()
  const initialLine = SERVICE_LINES[params.get('prestacion')] ? params.get('prestacion') : ''
  const [form, setForm] = useState({ ...EMPTY, serviceLine: initialLine, modality: forcedModality(initialLine) || '' })
  const [step, setStep] = useState(0)
  const [local, setLocal] = useState({})
  const [sent, setSent] = useState(null)
  const cmd = useCommand()
  const heading = useRef(null)
  const errors = { ...(cmd.error?.fields || {}), ...local }

  useEffect(() => { heading.current?.focus() }, [step, sent])
  // Si la base rechaza algún campo, volvemos al primer paso que tiene error.
  useEffect(() => {
    const keys = Object.keys(cmd.error?.fields || {})
    if (keys.length) setStep(Math.min(...keys.map((k) => FIELD_STEP[k] ?? 2)))
  }, [cmd.error])

  const update = (patch) => { setForm((f) => ({ ...f, ...patch })); setLocal({}) }
  const set = (k) => (e) => update({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const chooseLine = (line) => update({ serviceLine: line, modality: forcedModality(line) || (forcedModality(form.serviceLine) ? '' : form.modality) })

  function next(e) {
    e.preventDefault()
    const errs = validateStep(step, form)
    if (Object.keys(errs).length) { setLocal(errs); return }
    if (step < 2) { setStep(step + 1); return }
    const r = cmd.run({ type: 'request.create', data: { ...form, phone: normalizePhone(form.phone) } })
    if (r) setSent(form.name.trim().split(' ')[0])
  }

  if (sent) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <Card className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-verde-50 text-verde"><Icon name="check" className="h-7 w-7" /></span>
          <h1 ref={heading} tabIndex={-1} className="mt-4 text-2xl font-bold outline-none">¡Gracias, {sent}!</h1>
          <p className="mt-2 text-tinta/80">Recibimos tu consulta. <strong>Te respondemos por WhatsApp dentro de las 24 horas</strong> para coordinar tu primera consulta.</p>
          <p className="mt-2 text-sm text-tinta/70">{SERVICE_LINES[form.serviceLine]} · {form.modality === 'online' ? 'Online' : 'Presencial'} · {TIME_SLOTS[form.timeSlot]}</p>
          <Button className="mt-6" variant="secondary" onClick={() => { setForm(EMPTY); setStep(0); setSent(null); cmd.reset() }}>Enviar otra consulta</Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none sm:text-3xl">Solicitar consulta</h1>
      <p className="mt-1 text-tinta/80">Contanos qué deporte hacés y te respondemos en el día.</p>

      <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Pasos">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}>
            <span className={cx('block h-1.5 rounded-full', i <= step ? 'bg-verde' : 'bg-azul/15')} />
            <span className={cx('mt-1 block text-xs font-semibold', i === step ? 'text-verde' : 'text-tinta/60')}>{i + 1}. {s}</span>
          </li>
        ))}
      </ol>

      <Card className="mt-4">
        <form onSubmit={next} noValidate className="space-y-5">
          {cmd.error && !Object.keys(cmd.error.fields || {}).length && <ErrorBox error={cmd.error} />}
          {Object.keys(errors).length > 0 && <Alert tone="error">Revisá lo marcado. Lo que escribiste queda guardado.</Alert>}

          {step === 0 && (
            <>
              <fieldset className="min-w-0">
                <legend className="label">¿Qué prestación buscás?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(SERVICE_LINES).map(([k, label]) => (
                    <label key={k} className={cx('flex cursor-pointer gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-ambar', form.serviceLine === k ? 'border-verde bg-verde-50' : 'border-azul/20 bg-white hover:border-verde/60')}>
                      <input type="radio" name="serviceLine" value={k} checked={form.serviceLine === k} onChange={() => chooseLine(k)} className="sr-only" />
                      <span className={cx('h-fit rounded-lg p-2', form.serviceLine === k ? 'bg-verde text-white' : 'bg-niebla text-azul')}><Icon name={LINE_INFO[k][0]} /></span>
                      <span>
                        <span className="block text-sm font-semibold">{label}</span>
                        <span className="block text-xs text-tinta/70">{LINE_INFO[k][1]}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {errors.serviceLine && <p className="mt-1 text-sm font-medium text-rojo">{errors.serviceLine}</p>}
              </fieldset>
              <fieldset className="min-w-0">
                <legend className="label">¿Cómo preferís atenderte?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {[['presencial', 'Presencial', 'Belgrano, CABA'], ['online', 'Online', 'Videollamada']].map(([v, l, sub]) => {
                    const forced = forcedModality(form.serviceLine)
                    const disabled = !!forced && forced !== v
                    return (
                      <label key={v} className={cx('flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm', disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer',
                        form.modality === v ? 'border-verde bg-verde-50 font-semibold text-verde-800' : 'border-azul/20 bg-white')}>
                        <input type="radio" name="modality" value={v} checked={form.modality === v} disabled={disabled} onChange={set('modality')} className="accent-verde" />
                        <span>{l}<span className="block text-xs font-normal text-tinta/60">{sub}</span></span>
                      </label>
                    )
                  })}
                </div>
                {errors.modality && <p className="mt-1 text-sm font-medium text-rojo">{errors.modality}</p>}
              </fieldset>
            </>
          )}

          {step === 1 && (
            <fieldset className="min-w-0">
              <legend className="label">¿Qué franja te queda mejor?</legend>
              <p className="mb-2 text-xs text-tinta/60">Es una preferencia: te proponemos el horario exacto al responderte.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(TIME_SLOTS).map(([k, label]) => (
                  <label key={k} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm', form.timeSlot === k ? 'border-verde bg-verde-50 font-semibold text-verde-800' : 'border-azul/20 bg-white')}>
                    <input type="radio" name="timeSlot" value={k} checked={form.timeSlot === k} onChange={set('timeSlot')} className="accent-verde" />
                    <Icon name="clock" className="h-4 w-4" /> {label}
                  </label>
                ))}
              </div>
              {errors.timeSlot && <p className="mt-1 text-sm font-medium text-rojo">{errors.timeSlot}</p>}
            </fieldset>
          )}

          {step === 2 && (
            <>
              <Field label="Nombre y apellido" error={errors.name}>{(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={set('name')} />}</Field>
              <Field label="Celular (WhatsApp)" error={errors.phone} hint="10 dígitos: código de área sin 0 y número sin 15. Ej.: 11 5555 1234">
                {(p) => <input {...p} className="input" type="tel" inputMode="numeric" autoComplete="tel-national" value={form.phone} onChange={set('phone')} placeholder="11 5555 1234" />}
              </Field>
              <Field label="¿Qué deporte o actividad hacés?" error={errors.sport}>{(p) => <input {...p} className="input" value={form.sport} onChange={set('sport')} placeholder="Running, rugby, ciclismo…" />}</Field>
              <Field label="Correo (opcional)" error={errors.email}>{(p) => <input {...p} className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />}</Field>
              <Field label="Contanos tu objetivo (opcional)">{(p) => <textarea {...p} className="input min-h-24" value={form.message} onChange={set('message')} placeholder="Ej.: preparo mi primera maratón en abril" maxLength={600} />}</Field>
              <div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={form.consent} onChange={set('consent')} className="mt-1 h-4 w-4 accent-verde" aria-invalid={errors.consent ? 'true' : undefined} />
                  <span>Acepto que usen estos datos para responderme. Es una demo: no cargues datos reales.</span>
                </label>
                {errors.consent && <p className="mt-1 text-sm font-medium text-rojo">{errors.consent}</p>}
              </div>
            </>
          )}

          <div className="flex gap-2">
            {step > 0 && <Button variant="secondary" size="lg" onClick={() => { setStep(step - 1); setLocal({}) }}>Atrás</Button>}
            <Button type="submit" size="lg" className="flex-1" disabled={cmd.pending}>{step < 2 ? 'Continuar' : cmd.pending ? 'Enviando…' : 'Enviar consulta'}</Button>
          </div>
          {step === 2 && <p className="text-center text-xs text-tinta/60">Te respondemos dentro de las 24 horas.</p>}
        </form>
      </Card>
    </div>
  )
}
