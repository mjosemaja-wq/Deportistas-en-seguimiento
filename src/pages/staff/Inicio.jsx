import { Link } from 'react-router-dom'
import { Badge, Card, Empty, PageTitle, Stat, Icon } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { staffSummary } from '../../db/queries.js'
import { formatDateLong, formatTime } from '../../engine/clock.js'

export default function Inicio() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const s = staffSummary(db, user, now)
  const front = ['recepcion', 'direccion'].includes(user.role)

  return (
    <>
      <PageTitle title={`Hola, ${user.name.replace(/^(Dra\.|Lic\.)\s/, '').split(' ')[0]}`} sub={formatDateLong(now)} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Turnos de hoy" value={s.todayAppointments.length} />
        <Stat label={user.role === 'profesional' ? 'Mis pacientes' : 'Pacientes'} value={s.patients} />
        {front && <Stat label="Solicitudes vencidas" value={s.overdueRequests} sub={`${s.openRequests} sin responder`} tone={s.overdueRequests ? 'alert' : undefined} />}
      </div>
      {front && s.overdueRequests > 0 && (
        <Link to="/equipo/solicitudes" className="mt-4 flex items-center gap-3 rounded-2xl bg-rojo px-4 py-3 text-white hover:bg-rojo-700">
          <Icon name="alert" />
          <span className="flex-1 text-sm font-semibold">{s.overdueRequests} {s.overdueRequests === 1 ? 'solicitud superó' : 'solicitudes superaron'} las 24 h sin respuesta. Respondelas primero.</span>
          <span aria-hidden="true">→</span>
        </Link>
      )}
      <Card className="mt-6">
        <h2 className="text-lg font-bold">Agenda de hoy</h2>
        {s.todayAppointments.length === 0
          ? <div className="mt-3"><Empty title="Sin turnos hoy">La agenda completa llega en la fase 2.</Empty></div>
          : (
            <ul className="mt-3 divide-y divide-azul/10">
              {s.todayAppointments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  <span className="num w-14 font-titulo text-lg font-bold text-azul">{formatTime(a.start)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{a.patientName}</span>
                    <span className="block text-sm text-tinta/70">{a.serviceName} · {a.professionalName} · {a.roomName}</span>
                  </span>
                  <Badge status={a.status}>{a.status}</Badge>
                </li>
              ))}
            </ul>
          )}
      </Card>
    </>
  )
}
