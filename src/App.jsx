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
import Agenda from './pages/staff/Agenda.jsx'
import Cobros from './pages/staff/Cobros.jsx'
import Cuenta from './pages/staff/Cuenta.jsx'
import Prestaciones from './pages/staff/Prestaciones.jsx'
import Comprobante from './pages/Comprobante.jsx'
import Ficha from './pages/staff/Ficha.jsx'
import Accesos from './pages/staff/Accesos.jsx'
import Informes from './pages/staff/Informes.jsx'
import Configuracion from './pages/staff/Configuracion.jsx'
import Cierres from './pages/staff/Cierres.jsx'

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
          <Route path="pacientes/:id" element={<RequireRole roles={['direccion', 'profesional']}><Ficha /></RequireRole>} />
          <Route path="accesos" element={<RequireRole roles={['direccion']}><Accesos /></RequireRole>} />
          <Route path="informes" element={<RequireRole roles={['recepcion', 'direccion']}><Informes /></RequireRole>} />
          <Route path="cierres" element={<RequireRole roles={['recepcion', 'direccion']}><Cierres /></RequireRole>} />
          <Route path="configuracion" element={<RequireRole roles={['direccion']}><Configuracion /></RequireRole>} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="cobros" element={<RequireRole roles={['recepcion', 'direccion']}><Cobros /></RequireRole>} />
          <Route path="cuenta/:patientId" element={<RequireRole roles={['recepcion', 'direccion']}><Cuenta /></RequireRole>} />
          <Route path="prestaciones" element={<RequireRole roles={['direccion']}><Prestaciones /></RequireRole>} />
        </Route>
        <Route path="comprobante/:id" element={<RequireRole roles={['paciente', 'recepcion', 'direccion']}><Comprobante /></RequireRole>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
