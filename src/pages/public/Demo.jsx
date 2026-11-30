import { useState } from 'react'
import { Alert, Button, Card } from '../../ui/components.jsx'
import { useDb } from '../../ui/hooks.js'
import { resetDatabase } from '../../db/store.js'
import { formatDateTime } from '../../engine/clock.js'

const PHASES = [
  { n: 1, title: 'Modelo, motor de reglas e ingreso', status: 'Lista para revisar', items: [
    'Modelo de datos completo y semilla: 24 pacientes, 70 turnos, 40 mediciones, 30 planes, 45 cobros, 6 comandos, propuestas y un cierre.',
    'Motor de reglas fuera de la interfaz con reloj fijo en pruebas (agenda, precios, cargos, seña, vencimiento, derivados).',
    'Base sobre localStorage con transacciones atómicas, id de comando, revisión esperada y eventos.',
    'Sitio público, formulario de consulta, ingreso con cuentas de prueba y registro que siempre crea pacientes.',
    'Tablero de solicitudes por antigüedad con Vencida a las 24 h; convertir en paciente y reservar la primera consulta en una sola operación.',
    'Listado de pacientes filtrado por rol y portal del paciente con su próximo turno.',
  ] },
  { n: 2, title: 'Agenda, turnos y cobros', status: 'Pendiente', items: [
    'Agenda por profesional y consultorio, reprogramar, cancelar, ausencia con cargo y seña obligatoria.',
    'Precios con vigencia, cobros con recibo correlativo, comprobante para reintegro, anulaciones.',
    'Recordatorio por WhatsApp con texto armado y descarga .ics.',
  ] },
  { n: 3, title: 'Ficha clínica, mediciones, planes y accesos', status: 'Pendiente', items: [
    'Historia y mediciones versionadas con gráficos de evolución; corrección que conserva versión.',
    'Planes con una sola versión vigente, «A revisar» al cambiar de temporada.',
    'Interconsulta por 7 días, registro de aperturas y portal completo del paciente.',
  ] },
  { n: 4, title: 'Informes, conciliación y pruebas adversas', status: 'Pendiente', items: [
    'Ingresos, tiempo de respuesta y seguimiento pendiente con CSV que concilia.',
    'Propuestas y ajustes vinculados, cierre de caja, pantalla de pruebas de concurrencia y rollback.',
  ] },
]

export default function Demo() {
  const db = useDb()
  const [done, setDone] = useState(false)
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-bold sm:text-3xl">Sobre esta demo</h1>
      <p className="mt-2 text-tinta/80">Todo se guarda en este navegador (localStorage). Los datos son inventados y se generan alrededor de la fecha de la primera carga.</p>
      <div className="mt-6 space-y-4">
        {PHASES.map((p) => (
          <Card key={p.n}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Fase {p.n} · {p.title}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.n === 1 ? 'bg-verde text-white' : 'bg-niebla text-azul'}`}>{p.status}</span>
            </div>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-tinta/85">{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </Card>
        ))}
      </div>
      <Card className="mt-6">
        <h2 className="text-lg font-bold">Base de datos local</h2>
        <p className="mt-1 text-sm text-tinta/75">Semilla generada: {formatDateTime(db.meta.seededAt)} · revisión {db.meta.dbRev} · {db.commands.length} comandos · {db.events.length} eventos.</p>
        {done && <div className="mt-3"><Alert tone="success">Listo: la base volvió al estado inicial con una semilla nueva.</Alert></div>}
        <Button className="mt-4" variant="danger" onClick={() => { if (window.confirm('Se borran los cambios hechos en este navegador y se genera la semilla de nuevo. ¿Seguimos?')) { resetDatabase(); setDone(true) } }}>
          Restablecer datos de ejemplo
        </Button>
      </Card>
    </div>
  )
}
