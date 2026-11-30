import { useParams } from 'react-router-dom'
import { Empty, PageTitle } from '../../ui/components.jsx'

const INFO = {
  agenda: ['Agenda', 2, 'Turnos por profesional y consultorio, reprogramación, cancelación, ausencias, seña y recordatorios.'],
  cobros: ['Cobros', 2, 'Cobros con recibo correlativo, comprobante para reintegro y anulaciones.'],
  mediciones: ['Mediciones y planes', 3, 'Ficha clínica con mediciones versionadas, gráficos de evolución y planes publicados al portal.'],
  accesos: ['Registro de accesos', 3, 'Interconsultas con vencimiento y registro de cada apertura de ficha.'],
  prestaciones: ['Prestaciones y consultorios', 2, 'Alta, edición y baja de prestaciones con duración, modalidad, precio con vigencia y requisitos, y horario de los consultorios.'],
  configuracion: ['Configuración y usuarios', 4, 'Alta de personal con rol y certificaciones, reglas editables y registro de auditoría.'],
  informes: ['Informes', 4, 'Ingresos, tiempo de respuesta, seguimiento pendiente y exportación CSV conciliada.'],
}

export default function Proximamente() {
  const { modulo } = useParams()
  const [title, phase, text] = INFO[modulo] || ['Módulo', '–', '']
  return (
    <>
      <PageTitle title={title} sub={`Se construye en la fase ${phase}.`} />
      <Empty title="Todavía no disponible">{text} Los datos de ejemplo ya están cargados en la base.</Empty>
    </>
  )
}
