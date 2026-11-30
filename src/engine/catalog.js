// Configuración del dominio: estados, transiciones válidas y parámetros de ejemplo.
// Todo lo que es "de ejemplo" en el briefing está concentrado acá.

export const CONFIG = {
  requestSlaHours: 24, // respuesta prometida a cada solicitud
  cancelFreeHours: 24, // cancelar con más anticipación no genera cargo
  lateFeePct: 50, // cargo por cancelación tardía o ausencia
  depositPct: 50, // seña exigida tras dos ausencias seguidas
  consecutiveNoShowsForDeposit: 2,
  shareDays: 7, // lectura por interconsulta
  followUpDays: 60, // sin medición en paciente activo -> seguimiento pendiente
  blockMinutes: 10,
  // 0 = domingo. Horario en minutos desde medianoche, hora local del consultorio.
  hours: {
    1: [9 * 60, 20 * 60], 2: [9 * 60, 20 * 60], 3: [9 * 60, 20 * 60],
    4: [9 * 60, 20 * 60], 5: [9 * 60, 20 * 60], 6: [9 * 60, 13 * 60],
  },
}

/** Reglas que dirección puede editar desde Configuración (con sus límites). */
export const EDITABLE_RULES = {
  cancelFreeHours: { label: 'Horas mínimas para cancelar sin cargo', min: 1, max: 72, unit: 'h' },
  lateFeePct: { label: 'Cargo por ausencia o cancelación tardía', min: 0, max: 100, unit: '%' },
  depositPct: { label: 'Seña tras dos ausencias seguidas', min: 0, max: 100, unit: '%' },
  shareDays: { label: 'Días de lectura por interconsulta', min: 1, max: 30, unit: 'días' },
  followUpDays: { label: 'Días sin medición para la alerta de seguimiento', min: 7, max: 365, unit: 'días' },
}
const DEFAULTS = { ...CONFIG }

/** Aplica la configuración vigente guardada en la base. Los cálculos nuevos la usan; lo ya registrado no cambia. */
export function applySettings(settings) {
  for (const k of Object.keys(EDITABLE_RULES)) CONFIG[k] = typeof settings?.[k] === 'number' ? settings[k] : DEFAULTS[k]
}

export const ROLES = {
  direccion: 'Dirección',
  profesional: 'Profesional',
  recepcion: 'Recepción',
  paciente: 'Paciente',
}

export const REQUEST_STATES = ['Nueva', 'Contactada', 'Agendada', 'Vencida', 'Descartada']
// "Vencida" no se guarda: se deriva de Nueva + 24 h sin respuesta (ver requestStatus).
export const REQUEST_TRANSITIONS = {
  Nueva: ['Contactada', 'Agendada', 'Descartada'],
  Contactada: ['Agendada', 'Descartada'],
  Agendada: [],
  Descartada: [],
}

export const APPOINTMENT_STATES = ['Reservado', 'Confirmado', 'Atendido', 'Ausente', 'Cancelado', 'Reprogramado']
export const APPOINTMENT_TRANSITIONS = {
  Reservado: ['Confirmado', 'Cancelado', 'Reprogramado', 'Ausente'],
  Confirmado: ['Atendido', 'Ausente', 'Cancelado', 'Reprogramado'],
  Atendido: [],
  Ausente: [],
  Cancelado: [],
  Reprogramado: [],
}
/** Estados que ocupan el bloque del profesional y del consultorio. */
export const OCCUPYING_STATES = ['Reservado', 'Confirmado', 'Atendido', 'Ausente']

export const PLAN_STATES = ['Borrador', 'Publicado', 'A revisar', 'Histórico']
export const PLAN_TRANSITIONS = {
  Borrador: ['Publicado'],
  Publicado: ['A revisar', 'Histórico'],
  'A revisar': ['Histórico'],
  Histórico: [],
}
/** Versión vigente = la que ve el paciente en su portal. */
export const CURRENT_PLAN_STATES = ['Publicado', 'A revisar']

export const SEASONS = {
  pretemporada: 'Pretemporada',
  competencia: 'Competencia',
  transicion: 'Transición',
}

/** Las cuatro prestaciones del sitio público. */
export const SERVICE_LINES = {
  deportiva: 'Nutrición deportiva',
  clinica: 'Nutrición clínica',
  antropometria: 'Antropometría',
  online: 'Consulta online',
}

/** Franja horaria preferida que deja la persona en la solicitud. */
export const TIME_SLOTS = {
  manana: 'Mañana (9 a 13)',
  tarde: 'Tarde (13 a 17)',
  ultima: 'Última hora (17 a 20)',
  sabado: 'Sábado (9 a 13)',
}

export const LEVELS = {
  recreativo: 'Recreativo',
  competitivo: 'Competitivo',
  alto: 'Alto rendimiento',
}

export const SERVICE_KINDS = {
  primera: 'Primera consulta',
  control: 'Control',
  antropometria: 'Antropometría',
  bioimpedancia: 'Bioimpedancia',
}

export const CERTIFICATIONS = { antropometria: 'Antropometría con protocolo de pliegues' }

export const BIOIMPEDANCE_PREP =
  'Para la bioimpedancia: vení con 3 horas de ayuno, sin actividad física intensa en las 12 horas previas, ' +
  'sin cafeína ni alcohol el día anterior y con la vejiga vacía. Indicación de ejemplo.'

export function canTransition(table, from, to) {
  return (table[from] || []).includes(to)
}
