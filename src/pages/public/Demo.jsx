import { useState } from 'react'
import { Alert, Button, Card } from '../../ui/components.jsx'
import { useDb } from '../../ui/hooks.js'
import { resetDatabase } from '../../db/store.js'
import { formatDateTime } from '../../engine/clock.js'
import { runSelfTests } from '../../db/selftest.js'

const PHASES = [
  { n: 1, title: 'Modelo, motor de reglas e ingreso', status: 'Hecha', items: [
    'Modelo de datos completo y semilla: 24 pacientes, 70 turnos, 40 mediciones, 30 planes, 45 cobros, 6 comandos, propuestas y un cierre.',
    'Motor de reglas fuera de la interfaz con reloj fijo en pruebas (agenda, precios, cargos, seña, vencimiento, derivados).',
    'Base sobre localStorage con transacciones atómicas, id de comando, revisión esperada y eventos.',
    'Inicio público con las cuatro prestaciones, primera consulta, modalidades, reintegro sin convenios y «Solicitar consulta» visible sin scroll.',
    'Solicitud en 3 pasos: prestación y modalidad, franja horaria y datos con celular de 10 dígitos validado.',
    'Ingreso con cuentas de prueba, redirección por rol y registro que siempre crea pacientes.',
    'Bandeja de solicitudes por antigüedad con Vencida a las 24 h; convertir en paciente y reservar la primera consulta en una sola operación.',
    'Listado de pacientes filtrado por rol y portal del paciente con su próximo turno, seña pendiente y saldo.',
  ] },
  { n: 2, title: 'Agenda, turnos, cobros y catálogo', status: 'Hecha', items: [
    'Agenda diaria y semanal por profesional y por consultorio, presencial y online, bloqueos con motivo y reprogramación validada.',
    'Cancelación con aviso de cargo, ausencias con cargo del 50 % y seña obligatoria tras dos ausencias.',
    'Cobros por prestación con medio y monto, recibo correlativo, comprobante para reintegro y anulación con motivo.',
    'Cuenta del paciente: prestaciones sin cobrar, cargos y saldo, recordatorio por WhatsApp y descarga .ics.',
    'Prestaciones y consultorios: alta, edición y baja, con duración, modalidad, precio con vigencia, requisitos y horario.',
  ] },
  { n: 3, title: 'Ficha, historia, mediciones, planes y accesos', status: 'Hecha', items: [
    'Ficha con datos, deporte, nivel, objetivo, período, profesional y línea de tiempo de prestaciones.',
    'Historia por secciones (clínica, alimentaria, deportiva y entrenamiento) con versiones y notas internas.',
    'Mediciones de antropometría (pliegues, perímetros, diámetros) y bioimpedancia con rangos, derivados, comparación y corrección versionada.',
    'Planes por período con energía diaria, g/kg de proteína y carbohidratos, plantilla de comidas, versiones y publicación.',
    'Seguimiento online, interconsulta que vence, registro de aperturas y portal «Mi seguimiento» completo con gráfico y comprobantes.',
  ] },
  { n: 4, title: 'Informes, configuración, auditoría y entrega', status: 'Lista para revisar', items: [
    'Informes con filtro de fechas y CSV: ocupación, prestaciones por tipo, ingresos por mes, ausentismo, tiempo de respuesta y pacientes sin medición reciente.',
    'Configuración: alta de personal con rol y certificaciones, reglas editables y registro de auditoría.',
    'Propuestas y ajustes vinculados, cierre de caja y pantalla de pruebas de concurrencia y rollback.',
    'Archivos SQL de referencia (esquema, RLS y datos), especificación de dominio y README final con recorrido y conciliación.',
  ] },
]

function SelfTests() {
  const [out, setOut] = useState(null)
  const passed = out?.results.filter((r) => r.ok).length
  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Pruebas adversas</h2>
          <p className="text-sm text-tinta/75">Corren en una base aislada en memoria con reloj fijo: no tocan tus datos. Muestran lo que se observó en cada caso.</p>
        </div>
        <Button onClick={() => setOut(runSelfTests())}>{out ? 'Volver a correr' : 'Correr pruebas'}</Button>
      </div>
      {out && (
        <>
          <div className="mt-3"><Alert tone={passed === out.results.length ? 'success' : 'error'} title={`${passed} de ${out.results.length} pruebas aprobadas`}>Ejecutadas el {formatDateTime(out.at)}.</Alert></div>
          <ol className="mt-3 space-y-2">
            {out.results.map((r) => (
              <li key={r.name} className={`rounded-xl border p-3 text-sm ${r.ok ? 'border-verde/30 bg-verde-50' : 'border-rojo/30 bg-rojo-50'}`}>
                <p className="font-semibold">{r.ok ? '✓' : '✗'} {r.name}</p>
                <p className="mt-0.5 text-tinta/80">{r.detail}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  )
}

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
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.status !== 'Pendiente' ? 'bg-verde text-white' : 'bg-niebla text-azul'}`}>{p.status}</span>
            </div>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-tinta/85">{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </Card>
        ))}
      </div>
      <SelfTests />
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
