import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert, Badge, Button, Empty, PageTitle, cx } from '../../ui/components.jsx'
import { useDb, useNow, useUser } from '../../ui/hooks.js'
import { execute, newCommandId } from '../../db/commands.js'
import { chartView } from '../../db/queries.js'
import { SEASONS, LEVELS } from '../../engine/catalog.js'
import { formatDate, formatDateTime } from '../../engine/clock.js'
import Resumen from './ficha/Resumen.jsx'
import Historia from './ficha/Historia.jsx'
import Mediciones from './ficha/Mediciones.jsx'
import Planes from './ficha/Planes.jsx'
import Seguimiento from './ficha/Seguimiento.jsx'
import Interconsultas from './ficha/Interconsultas.jsx'

const TABS = [['resumen', 'Resumen'], ['historia', 'Historia'], ['mediciones', 'Mediciones'], ['planes', 'Planes'], ['seguimiento', 'Seguimiento online'], ['accesos', 'Interconsultas']]

/** Registra la apertura en la base (con usuario y hora). Mismo id de comando en el doble montaje: un solo registro. */
function useChartOpen(patientId) {
  const ref = useRef({ patientId: null, id: null })
  const [state, setState] = useState({ status: 'pending' })
  useEffect(() => {
    if (ref.current.patientId !== patientId) ref.current = { patientId, id: newCommandId() }
    try {
      const r = execute({ id: ref.current.id, type: 'chart.open', entityId: patientId })
      setState({ status: 'ok', ...r })
    } catch (e) {
      setState({ status: 'error', message: e.message })
    }
  }, [patientId])
  return state
}

export default function Ficha() {
  const { id } = useParams()
  const db = useDb()
  const user = useUser()
  const now = useNow()
  const open = useChartOpen(id)
  const [tab, setTab] = useState('resumen')
  const chart = open.status === 'ok' ? chartView(db, user, id, now) : null

  if (open.status === 'pending') return <p className="text-sm text-tinta/60">Abriendo ficha…</p>
  if (open.status === 'error' || !chart) {
    return (
      <>
        <PageTitle title="Ficha no disponible" />
        <Alert tone="error" title="No tenés acceso a esta ficha">{open.message || 'La interconsulta venció o el paciente no está asignado a vos.'}</Alert>
        <Button className="mt-4" variant="secondary" to="/equipo/pacientes">← Volver a pacientes</Button>
      </>
    )
  }

  const p = chart.patient
  const acc = chart.access
  return (
    <>
      <PageTitle title={p.name}
        sub={[p.sport, p.level && LEVELS[p.level], p.season && SEASONS[p.season], p.onlineOnly && 'Online'].filter(Boolean).join(' · ')}
        actions={<Button variant="secondary" to="/equipo/pacientes">← Pacientes</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Badge>{p.professionalName}</Badge>
        {acc.via === 'asignado' && <Badge status="Agendada">Paciente asignado</Badge>}
        {acc.via === 'direccion' && <Badge status="Nueva">Acceso de dirección</Badge>}
        {acc.via === 'interconsulta' && <Badge status="Contactada">Interconsulta{acc.level === 'lectura' ? ' · solo lectura' : ''} hasta {formatDate(acc.share.expiresAt)}</Badge>}
        {chart.currentPlan?.status === 'A revisar' && <Badge status="A revisar">Plan a revisar</Badge>}
        {chart.followUpPending && <Badge status="Vencida">Seguimiento pendiente: sin medición en 60 días</Badge>}
        <span className="text-xs text-tinta/60">Apertura registrada: {formatDateTime(now)}</span>
      </div>
      {!chart.canWrite && <div className="mb-4"><Alert tone="info">Tenés esta ficha por interconsulta: podés leerla, pero no modificarla.</Alert></div>}

      <div role="tablist" aria-label="Secciones de la ficha" className="mb-4 flex gap-1 overflow-x-auto border-b border-azul/10">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx('shrink-0 border-b-2 px-3 py-2 text-sm font-semibold', tab === k ? 'border-verde text-verde' : 'border-transparent text-tinta/70 hover:text-azul')}>{label}</button>
        ))}
      </div>

      {tab === 'resumen' && <Resumen chart={chart} />}
      {tab === 'historia' && <Historia chart={chart} />}
      {tab === 'mediciones' && <Mediciones chart={chart} />}
      {tab === 'planes' && <Planes chart={chart} />}
      {tab === 'seguimiento' && <Seguimiento chart={chart} />}
      {tab === 'accesos' && <Interconsultas chart={chart} />}
      {!TABS.some(([k]) => k === tab) && <Empty title="Sección no encontrada" />}
    </>
  )
}
