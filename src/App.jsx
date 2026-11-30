import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useUser } from './ui/hooks.js'
import { homeFor } from './db/auth.js'
import PublicLayout from './ui/layouts/PublicLayout.jsx'
import StaffLayout from './ui/layouts/StaffLayout.jsx'
import PortalLayout from './ui/layouts/PortalLayout.jsx'
import Home from './pages/public/Home.jsx'
import Solicitud from './pages/public/Solicitud.jsx'
import Login from './pages/public/Login.jsx'
import Registro from './pages/public/Registro.jsx'
import Demo from './pages/public/Demo.jsx'
import Portal from './pages/portal/Portal.jsx'
import Inicio from './pages/staff/Inicio.jsx'
import Solicitudes from './pages/staff/Solicitudes.jsx'
import Pacientes from './pages/staff/Pacientes.jsx'
import Proximamente from './pages/staff/Proximamente.jsx'

function RequireRole({ roles, children }) {
  const user = useUser()
  const loc = useLocation()
  if (!user) return <Navigate to="/ingresar" replace state={{ from: loc.pathname }} />
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />
  return children
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

const STAFF = ['direccion', 'profesional', 'recepcion']

export default function App() {
  return (
    <>
      <ScrollTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="solicitud" element={<Solicitud />} />
          <Route path="ingresar" element={<Login />} />
          <Route path="registro" element={<Registro />} />
          <Route path="demo" element={<Demo />} />
        </Route>
        <Route path="portal" element={<RequireRole roles={['paciente']}><PortalLayout /></RequireRole>}>
          <Route index element={<Portal />} />
        </Route>
        <Route path="equipo" element={<RequireRole roles={STAFF}><StaffLayout /></RequireRole>}>
          <Route index element={<Inicio />} />
          <Route path="solicitudes" element={<RequireRole roles={['recepcion', 'direccion']}><Solicitudes /></RequireRole>} />
          <Route path="pacientes" element={<Pacientes />} />
          <Route path="proximamente/:modulo" element={<Proximamente />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
