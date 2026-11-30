import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button, Card, Field } from '../../ui/components.jsx'
import { login, homeFor } from '../../db/auth.js'
import { DEMO_PASSWORD, USERS } from '../../db/seed.js'
import { ROLES } from '../../engine/catalog.js'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const nav = useNavigate()
  const loc = useLocation()

  function submit(e) {
    e.preventDefault()
    try {
      const u = login(email, password)
      const from = loc.state?.from
      nav(from && from !== '/ingresar' ? from : homeFor(u.role), { replace: true })
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 md:grid-cols-2">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Ingresar</h1>
        <p className="mt-2 text-tinta/80">Pacientes y equipo usan el mismo acceso. Tu rol lo define el consultorio.</p>
        <Card className="mt-6">
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Correo">{(p) => <input {...p} className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            <Field label="Contraseña">{(p) => <input {...p} className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
            <Button type="submit" size="lg" className="w-full">Ingresar</Button>
            <p className="text-center text-sm">¿Sos paciente y no tenés cuenta? <Link to="/registro" className="font-semibold text-verde underline">Creala acá</Link></p>
          </form>
        </Card>
      </div>
      <div>
        <h2 className="text-lg font-bold">Cuentas de prueba</h2>
        <p className="mt-1 text-sm text-tinta/75">Contraseña de todas: <code className="rounded bg-white px-1.5 py-0.5 font-semibold">{DEMO_PASSWORD}</code>. Tocá una para completar el formulario.</p>
        <ul className="mt-4 space-y-2">
          {USERS.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => { setEmail(u.email); setPassword(DEMO_PASSWORD); setError(null) }}
                className="card flex w-full items-center justify-between gap-3 p-3 text-left hover:border-verde">
                <span>
                  <span className="block text-sm font-semibold">{u.name}</span>
                  <span className="block text-xs text-tinta/60">{u.email}</span>
                </span>
                <span className="rounded-full bg-niebla px-2.5 py-0.5 text-xs font-semibold text-azul">{ROLES[u.role]}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
