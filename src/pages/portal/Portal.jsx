import { Alert, Card, Empty, Icon } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { portalSummary } from '../../db/queries.js'
import { depositAmount } from '../../engine/rules.js'
import { SEASONS } from '../../engine/catalog.js'
import { formatARS } from '../../engine/money.js'

const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
const hour = (d) => {
  const t = new Date(d)
  return t.getMinutes() === 0 ? `${t.getHours()}` : `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`
}

export default function Portal() {
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const s = portalSummary(db, user, now)
  if (!s) return <Empty title="Tu ficha se está preparando">Recepción te va a asignar un profesional y tu primera consulta.</Empty>
  const first = s.patient.name.split(' ')[0]
  const isFirst = s.next?.serviceName?.startsWith('Primera')

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Hola, {first}</h1>
        <p className="text-sm text-tinta/75">{[s.patient.sport, s.patient.season && SEASONS[s.patient.season]].filter(Boolean).join(' · ') || 'Bienvenido a tu espacio'}</p>
      </div>

      <Card className="border-verde/30">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-verde"><Icon name="calendar" className="h-4 w-4" /> Próximo turno</p>
        {s.next ? (
          <>
            <p className="mt-2 font-titulo text-xl font-bold text-azul">
              Tu {isFirst ? 'primera consulta' : 'próximo control'} es el {weekday.format(new Date(s.next.start))} a las {hour(s.next.start)}
            </p>
            <p className="mt-1 text-sm text-tinta/75">{s.next.serviceName} con {s.professionalName} · {s.next.modality === 'online' ? 'Online' : s.next.roomName}</p>
            {s.next.modality === 'online' && s.next.videoLink && <p className="mt-2 text-sm">Enlace de la videollamada: <a className="font-semibold text-verde underline" href={s.next.videoLink} target="_blank" rel="noreferrer">abrir</a></p>}
            {s.next.prep && <div className="mt-3"><Alert tone="info" title="Cómo prepararte">{s.next.prep}</Alert></div>}
            {s.next.requiresDeposit && !s.next.depositMovementId && (
              <div className="mt-3">
                <Alert tone="warning" title="Falta la seña para confirmar">
                  Para confirmar este turno necesitamos una seña de {formatARS(depositAmount(s.next))}. Podés abonarla en recepción o por transferencia y avisarnos.
                </Alert>
              </div>
            )}
          </>
        ) : <p className="mt-2 text-sm text-tinta/75">No tenés turnos reservados. Escribinos para coordinar tu próximo control.</p>}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Saldo</p>
          <p className={`num mt-1 font-titulo text-3xl font-bold ${s.balance > 0 ? 'text-rojo' : 'text-verde'}`}>{s.balance > 0 ? formatARS(s.balance) : 'Al día'}</p>
          <p className="mt-1 text-sm text-tinta/70">{s.balance > 0 ? 'Podés abonarlo en tu próxima visita.' : 'No tenés pagos pendientes.'}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Tu profesional</p>
          <p className="mt-1 font-titulo text-lg font-bold text-azul">{s.professionalName}</p>
          <p className="mt-1 text-sm text-tinta/70">{s.patient.objective}</p>
        </Card>
      </div>

      <Empty title="Plan, mediciones y comprobantes">En la próxima versión vas a ver tu plan vigente, la evolución de tus mediciones y descargar tus comprobantes para reintegro.</Empty>
    </div>
  )
}
