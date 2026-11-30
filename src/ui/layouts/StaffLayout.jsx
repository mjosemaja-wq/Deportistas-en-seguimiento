import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Icon, Logo, cx } from '../components.jsx'
import { useDb, useNow, useUser } from '../hooks.js'
import { logout } from '../../db/auth.js'
import { ROLES } from '../../engine/catalog.js'
import { listRequests } from '../../db/queries.js'

const ITEMS = [
  { to: '/equipo', label: 'Inicio', icon: 'home', end: true },
  { to: '/equipo/solicitudes', label: 'Solicitudes', icon: 'inbox', roles: ['recepcion', 'direccion'], badge: true },
  { to: '/equipo/pacientes', label: 'Pacientes', icon: 'users' },
  { to: '/equipo/proximamente/agenda', label: 'Agenda', icon: 'calendar', phase: 2 },
  { to: '/equipo/proximamente/cobros', label: 'Cobros', icon: 'receipt', phase: 2, roles: ['recepcion', 'direccion'] },
  { to: '/equipo/proximamente/mediciones', label: 'Mediciones y planes', icon: 'scale', phase: 3, roles: ['profesional', 'direccion'] },
  { to: '/equipo/proximamente/accesos', label: 'Registro de accesos', icon: 'shield', phase: 3, roles: ['direccion'] },
  { to: '/equipo/proximamente/prestaciones', label: 'Prestaciones y consultorios', icon: 'clipboard', phase: 2, roles: ['direccion'] },
  { to: '/equipo/proximamente/informes', label: 'Informes', icon: 'chart', phase: 4, roles: ['recepcion', 'direccion'] },
  { to: '/equipo/proximamente/configuracion', label: 'Configuración y usuarios', icon: 'users', phase: 4, roles: ['direccion'] },
]

export default function StaffLayout() {
  const user = useUser()
  const db = useDb()
  const now = useNow()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const overdue = listRequests(db, user, now).filter((r) => r.displayStatus === 'Vencida').length
  const items = ITEMS.filter((i) => !i.roles || i.roles.includes(user.role))

  const menu = (
    <nav aria-label="Secciones del equipo" className="space-y-1">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.end} onClick={() => setOpen(false)}
          className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
            isActive ? 'bg-white text-azul' : 'text-white/85 hover:bg-white/10')}>
          <Icon name={i.icon} />
          <span className="flex-1">{i.label}</span>
          {i.badge && overdue > 0 && <span className="num rounded-full bg-rojo px-2 text-xs font-bold text-white" aria-label={`${overdue} vencidas`}>{overdue}</span>}
          {i.phase && <span className="rounded-full bg-white/15 px-2 text-[10px] font-semibold uppercase">Fase {i.phase}</span>}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen lg:flex">
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      <aside className="hidden w-64 shrink-0 flex-col bg-azul p-4 lg:flex">
        <Logo light />
        <div className="mt-8 flex-1">{menu}</div>
        <UserBox user={user} onLogout={() => { logout(); nav('/') }} />
      </aside>
      <header className="sticky top-0 z-30 flex items-center justify-between bg-azul px-4 py-3 lg:hidden">
        <Logo light />
        <button type="button" className="rounded-lg p-2 text-white" aria-expanded={open} aria-controls="menu-equipo" onClick={() => setOpen(!open)}>
          <Icon name={open ? 'close' : 'menu'} /><span className="sr-only">Menú</span>
        </button>
      </header>
      {open && (
        <div id="menu-equipo" className="bg-azul px-4 pb-4 lg:hidden">
          {menu}
          <div className="mt-4"><UserBox user={user} onLogout={() => { logout(); nav('/') }} /></div>
        </div>
      )}
      <main id="contenido" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
    </div>
  )
}

function UserBox({ user, onLogout }) {
  return (
    <div className="rounded-xl bg-white/10 p-3 text-white">
      <p className="truncate text-sm font-semibold">{user.name}</p>
      <p className="text-xs text-white/70">{ROLES[user.role]}</p>
      <button type="button" onClick={onLogout} className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-ambar hover:underline">
        <Icon name="logout" className="h-4 w-4" /> Salir
      </button>
    </div>
  )
}
