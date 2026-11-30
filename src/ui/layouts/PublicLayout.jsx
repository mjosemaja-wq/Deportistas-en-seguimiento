import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Button, Icon, Logo, cx } from '../components.jsx'
import { useUser } from '../hooks.js'
import { homeFor } from '../../db/auth.js'

const NAV = [
  ['/#prestaciones', 'Prestaciones'],
  ['/#equipo', 'Equipo'],
  ['/#como-funciona', 'Cómo funciona'],
  ['/demo', 'Demo'],
]

export default function PublicLayout() {
  const user = useUser()
  const [open, setOpen] = useState(false)
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      <header className="sticky top-0 z-30 border-b border-azul/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" aria-label="Pulso Nutrición Deportiva, inicio"><Logo /></Link>
          <nav aria-label="Principal" className="hidden items-center gap-1 md:flex">
            {NAV.map(([to, label]) => <a key={to} href={to} className="rounded-lg px-3 py-2 text-sm font-medium text-azul hover:bg-azul-50">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            {user
              ? <Button to={homeFor(user.role)} variant="secondary" size="sm" className="hidden sm:inline-flex">Mi espacio</Button>
              : <Button to="/ingresar" variant="secondary" size="sm" className="hidden sm:inline-flex">Ingresar</Button>}
            <Button to="/solicitud" size="sm" className="whitespace-nowrap">Solicitar consulta</Button>
            <button type="button" className="rounded-lg p-2 text-azul md:hidden" aria-expanded={open} aria-controls="menu-movil" onClick={() => setOpen(!open)}>
              <Icon name={open ? 'close' : 'menu'} /><span className="sr-only">Menú</span>
            </button>
          </div>
        </div>
        <nav id="menu-movil" aria-label="Menú móvil" className={cx('border-t border-azul/10 px-4 pb-3 md:hidden', !open && 'hidden')}>
          {NAV.map(([to, label]) => <a key={to} href={to} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-azul hover:bg-azul-50">{label}</a>)}
          {user && <NavLink to={homeFor(user.role)} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-azul hover:bg-azul-50">Mi espacio</NavLink>}
          {!user && <NavLink to="/ingresar" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-azul hover:bg-azul-50">Ingresar</NavLink>}
        </nav>
      </header>
      <main id="contenido" className="flex-1"><Outlet /></main>
      <footer className="bg-azul text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-3">
          <div>
            <Logo light />
            <p className="mt-3 text-sm text-white/80">Nutrición deportiva y clínica, presencial y online. Te respondemos dentro de las 24 horas.</p>
          </div>
          <div className="text-sm text-white/80">
            <p className="font-titulo font-semibold text-white">Horario</p>
            <p className="mt-2">Lunes a viernes de 9 a 20</p>
            <p>Sábados de 9 a 13</p>
          </div>
          <div className="text-sm text-white/80">
            <p className="font-titulo font-semibold text-white">Reintegros</p>
            <p className="mt-2">No trabajamos con convenios. Cada cobro trae un comprobante para que pidas el reintegro a tu prepaga u obra social.</p>
          </div>
        </div>
        <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-white/60">Demo con datos de ejemplo: nombres, celulares y valores son inventados. El sistema no da indicaciones automáticas.</p>
      </footer>
    </div>
  )
}
