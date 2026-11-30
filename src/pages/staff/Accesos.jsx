import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, Empty, PageTitle } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { accessLogView } from '../../db/queries.js'
import { ROLES } from '../../engine/catalog.js'
import { formatDateTime, toMs } from '../../engine/clock.js'

const VIA = { asignado: 'Asignado', interconsulta: 'Interconsulta', direccion: 'Dirección' }

export default function Accesos() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const data = accessLogView(db, user)
  const [q, setQ] = useState('')
  if (!data) return <Empty title="Solo dirección">El registro de accesos lo ve únicamente la dirección.</Empty>
  const entries = data.entries.filter((e) => !q || `${e.userName} ${e.patientName}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <PageTitle title="Registro de accesos" sub="Cada apertura de ficha queda registrada con usuario y hora. No se puede editar ni borrar." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="p-0 sm:p-0">
          <div className="p-4"><label className="block"><span className="sr-only">Buscar</span><input className="input" type="search" placeholder="Buscar por usuario o paciente" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
          {entries.length === 0 ? <div className="p-4"><Empty title="Sin aperturas registradas" /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="border-y border-azul/10 text-left text-xs uppercase tracking-wide text-tinta/60"><th className="px-4 py-2">Fecha y hora</th><th>Usuario</th><th>Paciente</th><th className="px-4">Acceso</th></tr></thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id} className="border-b border-azul/5">
                      <td className="num px-4 py-2">{formatDateTime(e.at)}</td>
                      <td>{e.userName}<span className="block text-xs text-tinta/60">{ROLES[e.role]}</span></td>
                      <td><Link className="hover:underline" to={`/equipo/pacientes/${e.patientId}`}>{e.patientName}</Link></td>
                      <td className="px-4"><Badge status={e.via === 'interconsulta' ? 'Contactada' : e.via === 'asignado' ? 'Agendada' : 'Nueva'}>{VIA[e.via]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-bold">Interconsultas</h2>
          {data.shares.length === 0 ? <div className="mt-3"><Empty title="Sin interconsultas" /></div> : (
            <ul className="mt-3 space-y-2">
              {data.shares.map((s) => {
                const active = !s.revokedAt && toMs(s.expiresAt) > now
                return (
                  <li key={s.id} className="rounded-xl border border-azul/10 p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p><strong>{s.patientName}</strong>: {s.fromName} → {s.toName}</p>
                      <Badge status={active ? 'Agendada' : 'Descartada'}>{active ? 'Vigente' : s.revokedAt ? 'Revocada' : 'Vencida'}</Badge>
                    </div>
                    <p className="text-xs text-tinta/60">{s.reason} · vence {formatDateTime(s.expiresAt)}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
