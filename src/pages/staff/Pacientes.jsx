import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, Empty, PageTitle } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { listPatients } from '../../db/queries.js'
import { SEASONS, LEVELS } from '../../engine/catalog.js'
import { formatDate, formatTime } from '../../engine/clock.js'
import { formatARS } from '../../engine/money.js'

export default function Pacientes() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const [q, setQ] = useState('')
  const [pro, setPro] = useState('')
  const rows = listPatients(db, user, now)
    .filter((p) => !q || `${p.name} ${p.sport} ${p.objective || ''}`.toLowerCase().includes(q.toLowerCase()))
    .filter((p) => !pro || p.professionalId === pro)
  const showBalance = user.role === 'recepcion' || user.role === 'direccion'

  return (
    <>
      <PageTitle title="Pacientes" sub={user.role === 'profesional' ? 'Tus pacientes asignados y los que te compartieron por interconsulta.' : 'Todos los pacientes del consultorio.'} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="block">
          <span className="sr-only">Buscar paciente</span>
          <input className="input" type="search" placeholder="Buscar por nombre, deporte u objetivo" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {user.role !== 'profesional' && (
          <label className="block">
            <span className="sr-only">Filtrar por profesional</span>
            <select className="input" value={pro} onChange={(e) => setPro(e.target.value)}>
              <option value="">Todos los profesionales</option>
              {db.professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {rows.length === 0 ? <Empty title="Sin resultados">Probá con otra búsqueda.</Empty> : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-azul/10">
            {rows.map((p) => (
              <li key={p.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center sm:px-6">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {p.clinical ? <Link className="text-azul hover:underline" to={`/equipo/pacientes/${p.id}`}>{p.name}</Link> : p.name}
                    {p.viaShare && <Badge className="ml-1">Interconsulta</Badge>}
                    {p.followUpPending && <Badge status="Vencida" className="ml-1">Sin medición en 60 días</Badge>}
                  </p>
                  <p className="truncate text-sm text-tinta/70">{p.sport || 'Sin deporte'}{p.level ? ` (${LEVELS[p.level]})` : ''} · {p.objective || 'Sin objetivo cargado'}</p>
                </div>
                <div className="text-sm">
                  <p>{p.professionalName}</p>
                  <p className="text-tinta/60">{p.season ? SEASONS[p.season] : p.onlineOnly ? 'Online' : 'Sin período'}{p.onlineOnly && p.season ? ' · Online' : ''}</p>
                </div>
                <div className="text-sm">
                  {p.nextAppointment
                    ? <><p className="num">{formatDate(p.nextAppointment.start)} {formatTime(p.nextAppointment.start)}</p><p className="text-tinta/60">{p.nextAppointment.serviceName}{p.nextAppointment.requiresDeposit && !p.nextAppointment.depositMovementId ? ' · requiere seña' : ''}</p></>
                    : <p className="text-tinta/60">Sin próximo turno</p>}
                </div>
                {showBalance && (
                  <Link to={`/equipo/cuenta/${p.id}`} className={`num text-sm font-semibold hover:underline sm:text-right ${p.balance > 0 ? 'text-rojo' : 'text-verde'}`}>
                    {p.balance > 0 ? `Debe ${formatARS(p.balance)}` : 'Cuenta al día'} →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="mt-3 text-xs text-tinta/60">{user.role === 'recepcion' ? 'Recepción ve datos, agenda y cuenta; nunca la historia clínica.' : 'Abrir una ficha queda registrado con tu usuario y la hora.'}</p>
    </>
  )
}
