import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Card, ErrorBox, Field } from '../../ui/components.jsx'
import { useCommand } from '../../ui/hooks.js'
import { login } from '../../db/auth.js'

export default function Registro() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', sport: '', password: '' })
  const cmd = useCommand()
  const nav = useNavigate()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const err = cmd.error?.fields || {}

  function submit(e) {
    e.preventDefault()
    // El formulario no envía rol: la base crea siempre una cuenta de paciente.
    const r = cmd.run({ type: 'auth.register', data: form })
    if (r) {
      login(form.email, form.password)
      nav('/portal', { replace: true })
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <h1 className="text-2xl font-bold sm:text-3xl">Creá tu cuenta</h1>
      <p className="mt-2 text-tinta/80">Para ver tus turnos, tu plan y tus comprobantes.</p>
      <Card className="mt-6">
        <form onSubmit={submit} noValidate className="space-y-4">
          {cmd.error && (Object.keys(err).length ? <Alert tone="error" title="Revisá los campos marcados" /> : <ErrorBox error={cmd.error} />)}
          <Field label="Nombre y apellido" error={err.name}>{(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={set('name')} />}</Field>
          <Field label="Correo" error={err.email}>{(p) => <input {...p} className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />}</Field>
          <Field label="Celular (opcional)" error={err.phone}>{(p) => <input {...p} className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />}</Field>
          <Field label="Deporte (opcional)">{(p) => <input {...p} className="input" value={form.sport} onChange={set('sport')} />}</Field>
          <Field label="Contraseña" error={err.password} hint="Al menos 8 caracteres.">{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}</Field>
          <Button type="submit" size="lg" className="w-full" disabled={cmd.pending}>Crear cuenta</Button>
          <p className="text-xs text-tinta/60">Demo sin confirmación por correo. No uses una contraseña real.</p>
        </form>
      </Card>
    </div>
  )
}
