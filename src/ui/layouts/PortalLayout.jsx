import { Link, Outlet, useNavigate } from 'react-router-dom'
import { Icon, Logo } from '../components.jsx'
import { useUser } from '../hooks.js'
import { logout } from '../../db/auth.js'

export default function PortalLayout() {
  const user = useUser()
  const nav = useNavigate()
  return (
    <div className="min-h-screen">
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      <header className="bg-verde">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link to="/" aria-label="Ir al sitio"><Logo light /></Link>
          <button type="button" onClick={() => { logout(); nav('/') }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white hover:bg-white/10">
            <Icon name="logout" className="h-4 w-4" /> Salir
          </button>
        </div>
      </header>
      <main id="contenido" className="mx-auto max-w-3xl px-4 py-6">
        <p className="sr-only">Sesión de {user?.name}</p>
        <Outlet />
      </main>
    </div>
  )
}
