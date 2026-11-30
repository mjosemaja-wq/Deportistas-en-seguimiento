import { useState } from 'react'
import { Alert, Button, Card, ErrorBox, Field, Icon } from '../../ui/components.jsx'
import { useCommand } from '../../ui/hooks.js'

const EMPTY = { name: '', phone: '', email: '', sport: '', modality: 'presencial', message: '', consent: false }

export default function Solicitud() {
  const [form, setForm] = useState(EMPTY)
  const cmd = useCommand()
  const [sent, setSent] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const err = cmd.error?.fields || {}

  function submit(e) {
    e.preventDefault()
    const r = cmd.run({ type: 'request.create', data: form })
    if (r) setSent(form.name.split(' ')[0])
  }

  if (sent) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <Card className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-verde-50 text-verde"><Icon name="check" className="h-7 w-7" /></span>
          <h1 className="mt-4 text-2xl font-bold">¡Gracias, {sent}!</h1>
          <p className="mt-2 text-tinta/80">Recibimos tu consulta. Te escribimos por WhatsApp dentro de las 24 horas para coordinar tu primera consulta.</p>
          <Button className="mt-6" variant="secondary" onClick={() => { setForm(EMPTY); setSent(null); cmd.reset() }}>Enviar otra consulta</Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-bold sm:text-3xl">Dejá tu consulta</h1>
      <p className="mt-2 text-tinta/80">Contanos qué deporte hacés y te respondemos en el día.</p>
      <Card className="mt-6">
        <form onSubmit={submit} noValidate className="space-y-4">
          <ErrorBox error={cmd.error && !Object.keys(err).length ? cmd.error : null} />
          {Object.keys(err).length > 0 && <Alert tone="error" title="Revisá los campos marcados">Lo que escribiste quedó guardado en el formulario.</Alert>}
          <Field label="Nombre y apellido" error={err.name}>{(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={set('name')} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Celular (WhatsApp)" error={err.phone} hint="Ej.: +54 9 11 5555-1234">{(p) => <input {...p} className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />}</Field>
            <Field label="Correo (opcional)" error={err.email}>{(p) => <input {...p} className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />}</Field>
          </div>
          <Field label="¿Qué deporte o actividad hacés?" error={err.sport}>{(p) => <input {...p} className="input" value={form.sport} onChange={set('sport')} placeholder="Running, rugby, ciclismo…" />}</Field>
          <fieldset className="min-w-0">
            <legend className="label">¿Cómo preferís atenderte?</legend>
            <div className="grid grid-cols-2 gap-2">
              {[['presencial', 'Presencial'], ['online', 'Online']].map(([v, l]) => (
                <label key={v} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium ${form.modality === v ? 'border-verde bg-verde-50 text-verde-800' : 'border-azul/20 bg-white'}`}>
                  <input type="radio" name="modality" value={v} checked={form.modality === v} onChange={set('modality')} className="accent-verde" /> {l}
                </label>
              ))}
            </div>
            {err.modality && <p className="mt-1 text-sm font-medium text-rojo">{err.modality}</p>}
          </fieldset>
          <Field label="Contanos qué buscás" error={err.message}>{(p) => <textarea {...p} className="input min-h-28" value={form.message} onChange={set('message')} placeholder="Ej.: preparo mi primera maratón en abril" maxLength={600} />}</Field>
          <div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={form.consent} onChange={set('consent')} className="mt-1 h-4 w-4 accent-verde" aria-invalid={err.consent ? 'true' : undefined} />
              <span>Acepto que usen estos datos para responderme. Esta es una demo: no cargues datos reales.</span>
            </label>
            {err.consent && <p className="mt-1 text-sm font-medium text-rojo">{err.consent}</p>}
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={cmd.pending}>{cmd.pending ? 'Enviando…' : 'Enviar consulta'}</Button>
        </form>
      </Card>
    </div>
  )
}
