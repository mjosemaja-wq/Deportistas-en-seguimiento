// Semilla de ejemplo. Todos los nombres, celulares y valores son inventados.
// Se construye relativa al momento de la primera carga ("ancla") para que la agenda
// tenga turnos pasados y futuros. Es determinista: la misma ancla da los mismos datos.
// Los comandos de la semilla describen antecedentes: NO se re-ejecutan al cargar.
import { MIN, HOUR, DAY, iso, startOfDay, addDays } from '../engine/clock.js'
import { deriveMeasurement, findConflicts, firstFreeRoom, isWithinBusinessHours, priceAt } from '../engine/rules.js'
import { BIOIMPEDANCE_PREP } from '../engine/catalog.js'
import { fingerprint } from '../engine/hash.js'

export const DEMO_PASSWORD = 'demo1234'
export const hashPassword = (pw) => fingerprint(`pulso:${pw}`)

function prng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pad = (n, w = 2) => String(n).padStart(w, '0')

export const USERS = [
  { id: 'u-dir', email: 'direccion@demo.ar', role: 'direccion', name: 'Dra. Valeria Sosa' },
  { id: 'u-pro1', email: 'camila@demo.ar', role: 'profesional', name: 'Lic. Camila Ibarra' },
  { id: 'u-pro2', email: 'julieta@demo.ar', role: 'profesional', name: 'Lic. Julieta Paz' },
  { id: 'u-rec', email: 'recepcion@demo.ar', role: 'recepcion', name: 'Martina Ríos' },
  { id: 'u-pac1', email: 'tomas@demo.ar', role: 'paciente', name: 'Tomás Herrera' },
  { id: 'u-pac2', email: 'sofia@demo.ar', role: 'paciente', name: 'Sofía Méndez' },
]

const PROFESSIONALS = [
  { id: 'pro-dir', userId: 'u-dir', name: 'Dra. Valeria Sosa', title: 'Dirección médica', focus: 'Nutrición y medicina del deporte', certifications: [], color: 'azul' },
  { id: 'pro-1', userId: 'u-pro1', name: 'Lic. Camila Ibarra', title: 'Nutricionista', focus: 'Nutrición deportiva · Antropometría', certifications: ['antropometria'], color: 'verde' },
  { id: 'pro-2', userId: 'u-pro2', name: 'Lic. Julieta Paz', title: 'Nutricionista', focus: 'Alimentación basada en plantas · Antropometría', certifications: ['antropometria'], color: 'ambar' },
]

const WEEK = { 1: [540, 1200], 2: [540, 1200], 3: [540, 1200], 4: [540, 1200], 5: [540, 1200] }
const ROOMS = [
  { id: 'room-1', name: 'Consultorio 1', hours: { ...WEEK, 6: [540, 780] }, active: true, rev: 1 }, // lun a vie 9-20, sáb 9-13
  { id: 'room-2', name: 'Consultorio 2', hours: { ...WEEK }, active: true, rev: 1 }, // lun a vie 9-20, sábados cerrado
]

const SERVICES = [
  { id: 's-prim-dep', name: 'Primera consulta deportiva', line: 'Nutrición deportiva', kind: 'primera', modality: 'presencial', duration: 60, requiresCert: null, prep: null,
    includes: 'Historia, antropometría y diseño del plan para deportistas recreativos o competitivos.' },
  { id: 's-prim-cli', name: 'Primera consulta clínica', line: 'Nutrición clínica', kind: 'primera', modality: 'presencial', duration: 60, requiresCert: null, prep: null,
    includes: 'Anamnesis, bioimpedancia y plan para sobrepeso, diabetes, hipertensión, tiroides y otras condiciones.' },
  { id: 's-ctrl', name: 'Control presencial', line: 'Seguimiento', kind: 'control', modality: 'presencial', duration: 30, requiresCert: null, prep: null,
    includes: 'Revisión del plan, mediciones básicas y ajustes.' },
  { id: 's-antro', name: 'Antropometría', line: 'Antropometría', kind: 'antropometria', modality: 'presencial', duration: 30, requiresCert: 'antropometria', prep: null,
    includes: 'Evaluación de composición corporal con protocolo de pliegues y perímetros.' },
  { id: 's-bio', name: 'Bioimpedancia', line: 'Nutrición clínica', kind: 'bioimpedancia', modality: 'presencial', duration: 20, requiresCert: null, prep: BIOIMPEDANCE_PREP,
    includes: 'Composición corporal por bioimpedancia. Requiere preparación.' },
  { id: 's-prim-onl', name: 'Primera consulta online', line: 'Consulta online', kind: 'primera', modality: 'online', duration: 60, requiresCert: null, prep: null,
    includes: 'Primera consulta por videollamada, plan por descarga y seguimiento remoto.' },
  { id: 's-ctrl-onl', name: 'Control online', line: 'Consulta online', kind: 'control', modality: 'online', duration: 30, requiresCert: null, prep: null,
    includes: 'Control por videollamada con ajuste del plan.' },
]

const BASE_PRICES = { 's-prim-dep': 65000, 's-prim-cli': 60000, 's-ctrl': 40000, 's-antro': 35000, 's-bio': 25000, 's-prim-onl': 55000, 's-ctrl-onl': 35000 }

// [nombre, deporte, objetivo, temporada, profesional, tipo, ciudad, usuario]
const PATIENTS = [
  ['Tomás Herrera', 'Rugby', 'Ganar masa muscular en la pretemporada', 'pretemporada', 'pro-1', 'dep', 'CABA', 'u-pac1'],
  ['Sofía Méndez', 'Running', 'Preparar su primera maratón', 'competencia', 'pro-2', 'dep', 'CABA', 'u-pac2'],
  ['Lautaro Giménez', 'Ciclismo de ruta', 'Sostener el rendimiento en carreras largas', 'competencia', 'pro-dir', 'onl', 'Mendoza'],
  ['Carolina Benítez', 'Caminata', 'Bajar de peso con hipotiroidismo', null, 'pro-dir', 'cli', 'Vicente López'],
  ['Nicolás Ferreyra', 'Fútbol', 'Mejorar la recuperación entre partidos', 'competencia', 'pro-1', 'dep', 'CABA'],
  ['Agustina Rojas', 'Hockey', 'Llegar a la temporada con más energía', 'pretemporada', 'pro-2', 'dep', 'San Isidro'],
  ['Matías Acosta', 'Básquet', 'Recomposición corporal', 'transicion', 'pro-1', 'dep', 'CABA'],
  ['Valentina Luna', 'Natación', 'Alimentación para doble turno de entrenamiento', 'competencia', 'pro-2', 'dep', 'Avellaneda'],
  ['Joaquín Medina', 'Triatlón', 'Plan para su primer medio Ironman', 'pretemporada', 'pro-1', 'dep', 'CABA'],
  ['Micaela Torres', 'Crossfit', 'Ganar fuerza sin subir de categoría', 'competencia', 'pro-2', 'dep', 'Lanús'],
  ['Franco Navarro', 'Rugby', 'Subir masa muscular', 'pretemporada', 'pro-1', 'dep', 'CABA'],
  ['Julia Cabrera', 'Running', 'Correr 21 km con plan basado en plantas', 'transicion', 'pro-2', 'dep', 'CABA'],
  ['Ignacio Ruiz', 'Tenis', 'Hidratación y alimentación en torneos', 'competencia', 'pro-dir', 'dep', 'Olivos'],
  ['Florencia Molina', 'Vóley', 'Mejorar la composición corporal', 'pretemporada', 'pro-1', 'dep', 'CABA'],
  ['Santiago Ortiz', 'Remo', 'Rendimiento en regatas', 'competencia', 'pro-2', 'dep', 'Tigre'],
  ['Martina Suárez', 'Yoga', 'Ordenar la alimentación con diabetes tipo 2', null, 'pro-dir', 'cli', 'CABA'],
  ['Bruno Castro', 'Fútbol', 'Mantener el peso en la transición', 'transicion', 'pro-1', 'dep', 'Quilmes'],
  ['Lucía Romero', 'Trail running', 'Preparar una carrera de montaña', 'pretemporada', 'pro-2', 'dep', 'CABA'],
  ['Facundo Silva', 'Mountain bike', 'Alimentación en etapas largas', 'competencia', 'pro-1', 'onl', 'Córdoba'],
  ['Camila Vega', 'Natación', 'Más energía para entrenar', 'pretemporada', 'pro-2', 'dep', 'CABA'],
  ['Gonzalo Peralta', 'Pádel', 'Alimentación con hipertensión', null, 'pro-dir', 'cli', 'Martínez'],
  ['Paula Domínguez', 'Hockey', 'Recuperación entre partidos', 'competencia', 'pro-2', 'dep', 'CABA'],
  ['Emiliano Ríos', 'Básquet', 'Ganar masa muscular', 'pretemporada', 'pro-1', 'dep', 'Morón'],
  ['Renata Aguirre', 'Natación recreativa', 'Bajar de peso con sobrepeso', null, 'pro-dir', 'cli', 'CABA'],
]

// Solicitudes abiertas: [nombre, deporte, mensaje, prestación, modalidad, franja, horas desde que llegó]
// Las de más de 24 h se ven como Vencida (estado derivado).
const REQUEST_OPEN = [
  ['Ana Quiroga', 'Running', 'Preparo mi primera maratón y quiero llegar bien', 'deportiva', 'presencial', 'ultima', 3],
  ['Rodrigo Paz', 'Rugby', 'Estoy en pretemporada y necesito subir de peso', 'deportiva', 'presencial', 'tarde', 7],
  ['Diego Arce', 'Ciclismo', 'Soy de Neuquén, solo puedo atenderme online', 'online', 'online', 'manana', 12],
  ['Milagros Sosa', 'Hockey', 'Juego en primera y me canso en el segundo tiempo', 'antropometria', 'presencial', 'sabado', 20],
  ['Graciela Funes', 'Caminata', 'Tengo hipotiroidismo y quiero bajar de peso', 'clinica', 'presencial', 'manana', 27],
  ['Pedro Gauna', 'Crossfit', 'Quiero ganar masa muscular', 'deportiva', 'presencial', 'ultima', 36],
  ['Daniela Rey', 'Triatlón', 'Primer triatlón olímpico en marzo', 'deportiva', 'presencial', 'tarde', 52],
]

/**
 * Busca un horario libre para el profesional (y consultorio si es presencial) en el día dado.
 * Recorre los bloques empezando en un punto variable para repartir la agenda.
 */
function placeAppointment(appts, dayMs, service, professionalId, startHint, anchor) {
  let day = dayMs
  for (let tries = 0; tries < 14; tries++) {
    if (new Date(day).getDay() === 0) day = addDays(day, 1)
    for (let k = 0; k < 66; k++) {
      const minute = 9 * 60 + ((startHint + k * 10) % 660)
      const start = day + minute * MIN
      const end = start + service.duration * MIN
      if (!isWithinBusinessHours(start, service.duration)) continue
      if (Math.abs(start - anchor) < 2 * HOUR) continue
      // Reparte entre consultorios: los turnos pares prueban primero el Consultorio 2.
      const order = startHint % 20 < 10 ? ROOMS : [...ROOMS].reverse()
      const roomId = service.modality === 'presencial' ? firstFreeRoom(order, appts, start, end)?.id : null
      if (service.modality === 'presencial' && !roomId) continue
      const c = findConflicts(appts, { professionalId, roomId, start, end })
      if (c.professional || c.room) continue
      return { start, end, roomId }
    }
    day = addDays(day, 1)
  }
  throw new Error('Semilla: no se encontró horario libre')
}

export function buildSeed(anchorMs) {
  const rnd = prng(20261206)
  const today = startOfDay(anchorMs)
  const at = (ms) => iso(ms)
  const userById = Object.fromEntries(USERS.map((u) => [u.id, u]))
  const proUser = Object.fromEntries(PROFESSIONALS.map((p) => [p.id, p.userId]))

  const users = USERS.map((u) => ({ ...u, passwordHash: hashPassword(DEMO_PASSWORD), createdAt: at(addDays(today, -200)) }))

  const prices = Object.entries(BASE_PRICES).map(([serviceId, amount]) => ({
    id: `pr-${serviceId}-base`, serviceId, amount, validFrom: at(addDays(today, -180)), createdBy: 'u-dir', createdAt: at(addDays(today, -181)),
  }))
  // Aumento con vigencia futura: solo afecta turnos que se agenden desde esa fecha.
  prices.push({ id: 'pr-s-ctrl-aumento', serviceId: 's-ctrl', amount: 44000, validFrom: at(addDays(today, 10)), createdBy: 'u-dir', createdAt: at(addDays(today, -2)) })

  /* ── Pacientes ── */
  const patients = PATIENTS.map(([name, sport, objective, season, professionalId, kind, city, userId], i) => ({
    id: `pac-${pad(i + 1)}`,
    userId: userId || null,
    name,
    phone: `11${pad(55500010 + i * 3, 8)}`, // 10 dígitos
    level: kind === 'cli' ? 'recreativo' : ['competitivo', 'recreativo', 'alto'][i % 3],
    email: userId ? userById[userId].email : null,
    birthYear: 1984 + Math.floor(rnd() * 20),
    sport,
    objective,
    season,
    kind, // dep | cli | onl (solo para la semilla)
    onlineOnly: kind === 'onl',
    city,
    professionalId,
    status: 'activo',
    createdAt: at(addDays(today, -70 + i)),
    rev: 1,
  }))
  const tomas = patients[0]
  tomas.rev = 5 // cinco comandos aplicados explican su estado (ver commands)

  /* ── Turnos (70) ── */
  const svc = Object.fromEntries(SERVICES.map((s) => [s.id, s]))
  const appointments = []
  const plan = [] // [patientIndex, dayOffset, serviceId, forcedStatus]
  plan.push([0, -42, 's-prim-dep', 'Atendido'], [0, -28, 's-antro', 'Atendido'], [0, -14, 's-ctrl', 'Ausente'], [0, -7, 's-ctrl', 'Ausente'], [0, 3, 's-ctrl', 'Reservado'])
  patients.forEach((p, i) => {
    if (i === 0) return
    const first = p.kind === 'cli' ? 's-prim-cli' : p.kind === 'onl' ? 's-prim-onl' : 's-prim-dep'
    const certified = p.professionalId !== 'pro-dir'
    const second = p.kind === 'onl' ? 's-ctrl-onl' : p.kind === 'cli' ? 's-bio' : certified && i % 2 === 0 ? 's-antro' : 's-ctrl'
    const third = p.kind === 'onl' ? 's-ctrl-onl' : 's-ctrl'
    if (i <= 19) {
      const start = -40 + i
      plan.push([i, start, first], [i, start + 14, second], [i, start + 35, third])
    } else if (i === 22 || i === 23) {
      plan.push([i, -64 + (i - 22) * 2, first], [i, 5 + (i - 22), third])
    } else {
      const start = -20 + (i - 20)
      plan.push([i, start, first], [i, start + 21, second])
    }
  })
  plan.forEach(([pi, offset, serviceId, forced], n) => {
    const p = patients[pi]
    const s = svc[serviceId]
    const { start, end, roomId } = placeAppointment(appointments, addDays(today, offset), s, p.professionalId, (pi * 70 + n * 130) % 660, anchorMs)
    const bookedAt = Math.min(start - 7 * DAY, anchorMs - DAY)
    const price = priceAt(prices, serviceId, bookedAt)
    appointments.push({
      id: `tur-${pad(n + 1, 3)}`,
      patientId: p.id,
      serviceId,
      professionalId: p.professionalId,
      roomId,
      modality: s.modality,
      start: at(start),
      end: at(end),
      status: forced || (start < anchorMs ? 'Atendido' : n % 2 === 0 ? 'Confirmado' : 'Reservado'),
      price: price.amount,
      priceId: price.id,
      bookedAt: at(bookedAt),
      bookedBy: 'u-rec',
      videoLink: s.modality === 'online' ? `https://meet.example.com/pulso-${pad(n + 1, 3)}` : null,
      requiresDeposit: false,
      depositMovementId: null,
      cancelledAt: null,
      cancelReason: null,
      rescheduledFrom: null,
      rescheduledTo: null,
      attendedAt: start < anchorMs ? at(start + 50 * MIN) : null,
      rev: 1,
    })
  })
  // Casos especiales de la semilla
  const apptOf = (pi, k) => appointments.filter((a) => a.patientId === patients[pi].id)[k]
  const tomasNext = apptOf(0, 4)
  tomasNext.requiresDeposit = true // dos ausencias seguidas: exige seña antes de confirmar
  apptOf(6, 1).status = 'Ausente'
  const early = apptOf(11, 1)
  early.status = 'Cancelado'; early.cancelledAt = at(new Date(early.start).getTime() - 3 * DAY); early.cancelReason = 'Viaje por trabajo'
  const late = apptOf(14, 1)
  late.status = 'Cancelado'; late.cancelledAt = at(new Date(late.start).getTime() - 5 * HOUR); late.cancelReason = 'Se le superpuso un entrenamiento'
  appointments.sort((a, b) => a.start.localeCompare(b.start))

  /* ── Bloqueos de agenda con motivo (en horarios libres) ── */
  const blocks = []
  const addBlock = (target, resourceId, dayOffset, fromMin, durMin, reason) => {
    for (let d = dayOffset; d < dayOffset + 10; d++) {
      const day = addDays(today, d)
      if (new Date(day).getDay() === 0 || new Date(day).getDay() === 6) continue
      const start = day + fromMin * MIN
      const end = start + durMin * MIN
      const cand = { professionalId: target === 'professional' ? resourceId : null, roomId: target === 'room' ? resourceId : null, start, end }
      const c = findConflicts(appointments, cand)
      if (c.professional || c.room) continue
      blocks.push({ id: `blq-${pad(blocks.length + 1, 3)}`, professionalId: cand.professionalId, roomId: cand.roomId, start: at(start), end: at(end), reason,
        createdBy: 'u-dir', createdAt: at(anchorMs - 3 * DAY), liftedAt: null, liftedBy: null, rev: 1 })
      return
    }
  }
  addBlock('professional', 'pro-2', 4, 15 * 60, 120, 'Capacitación en antropometría')
  addBlock('room', 'room-2', 2, 9 * 60, 60, 'Mantenimiento del equipo de bioimpedancia')

  /* ── Movimientos: cargos, cobros (45 con recibo desde 0001) y una anulación ── */
  const movements = []
  let mv = 0
  const addMove = (m) => { movements.push({ id: `mov-${pad(++mv, 3)}`, voided: false, voidedAt: null, voidReason: null, voidedBy: null, ...m }); return movements[movements.length - 1] }
  const attended = appointments.filter((a) => a.status === 'Atendido')
  for (const a of appointments) {
    const t = new Date(a.start).getTime()
    if (a.status === 'Atendido') addMove({ kind: 'cargo', patientId: a.patientId, appointmentId: a.id, concept: `Prestación: ${svc[a.serviceId].name}`, amount: a.price, at: at(t + 50 * MIN), actorId: 'u-rec' })
    if (a.status === 'Ausente') addMove({ kind: 'cargo', patientId: a.patientId, appointmentId: a.id, concept: 'Cargo por ausencia (50 %)', amount: Math.round(a.price / 2), at: at(t + 60 * MIN), actorId: 'u-rec' })
    if (a.status === 'Cancelado' && a === late) addMove({ kind: 'cargo', patientId: a.patientId, appointmentId: a.id, concept: 'Cancelación con menos de 24 h (50 %)', amount: Math.round(a.price / 2), at: a.cancelledAt, actorId: 'u-rec' })
  }
  const methods = ['Efectivo', 'Transferencia', 'Débito', 'Crédito']
  const toPay = attended.slice(0, 44).map((a) => ({ a, amount: a.price, concept: `Prestación: ${svc[a.serviceId].name}`, t: new Date(a.start).getTime() + 55 * MIN }))
  const absent6 = apptOf(6, 1)
  toPay.push({ a: absent6, amount: Math.round(absent6.price / 2), concept: 'Cargo por ausencia (50 %)', t: new Date(absent6.start).getTime() + 2 * DAY })
  toPay.sort((x, y) => x.t - y.t)
  toPay.forEach(({ a, amount, concept, t }, k) => {
    addMove({ kind: 'cobro', patientId: a.patientId, appointmentId: a.id, concept, amount, method: methods[k % 4], receiptNo: pad(k + 1, 4), at: at(t), actorId: 'u-rec',
      professionalId: a.professionalId, serviceId: a.serviceId, serviceDate: a.start })
  })
  const voided = movements.find((m) => m.receiptNo === '0012')
  Object.assign(voided, { voided: true, voidedAt: at(new Date(voided.at).getTime() + 30 * MIN), voidReason: 'Se registró por error en otro paciente', voidedBy: 'u-dir' })
  addMove({ kind: 'anulacion', patientId: voided.patientId, appointmentId: voided.appointmentId, concept: `Anulación del recibo ${voided.receiptNo}`, amount: voided.amount, at: voided.voidedAt, actorId: 'u-dir', voidOf: voided.id })
  movements.sort((a, b) => a.at.localeCompare(b.at))

  /* ── Mediciones (40) ── */
  const base = patients.map((p) => {
    const h = 155 + Math.round(rnd() * 37)
    const bmi = p.kind === 'cli' ? 28 + rnd() * 4 : 21 + rnd() * 4.5
    const sf = p.kind === 'cli' ? 18 : 8
    return {
      heightCm: h, weightKg: Math.round(bmi * (h / 100) ** 2 * 10) / 10,
      skinfolds: Object.fromEntries(['triceps', 'subescapular', 'supraespinal', 'abdominal', 'muslo', 'pantorrilla'].map((k) => [k, Math.round((sf + rnd() * 9) * 10) / 10])),
      perimeters: { cintura: Math.round(70 + rnd() * 16 + (p.kind === 'cli' ? 14 : 0)), cadera: Math.round(90 + rnd() * 12 + (p.kind === 'cli' ? 8 : 0)), brazo: Math.round(28 + rnd() * 7), muslo: Math.round(50 + rnd() * 9), pantorrilla: Math.round(34 + rnd() * 5) },
      bioFatPct: Math.round((p.kind === 'cli' ? 30 + rnd() * 6 : 15 + rnd() * 6) * 10) / 10,
    }
  })
  const candidates = appointments.filter((a) => a.status === 'Atendido')
  const primary = candidates.filter((a) => ['primera', 'antropometria', 'bioimpedancia'].includes(svc[a.serviceId].kind))
  const secondary = candidates.filter((a) => svc[a.serviceId].kind === 'control')
  const chosen = [...primary, ...secondary].slice(0, 40).sort((a, b) => a.start.localeCompare(b.start))
  const measurements = chosen.map((a, k) => {
    const pi = patients.findIndex((p) => p.id === a.patientId)
    const b = base[pi]
    const s = svc[a.serviceId]
    const certified = a.professionalId !== 'pro-dir'
    const protocol = s.kind === 'bioimpedancia' || (s.id === 's-prim-cli') ? 'bioimpedancia'
      : certified && s.modality === 'presencial' && s.kind !== 'control' ? 'pliegues' : 'basica'
    // evolución suave entre mediciones del mismo paciente
    b.weightKg = Math.round((b.weightKg + (k === 0 ? 0 : (rnd() - 0.55) * 1.4)) * 10) / 10
    for (const f of Object.keys(b.skinfolds)) b.skinfolds[f] = Math.max(4, Math.round((b.skinfolds[f] - rnd() * 0.8 + 0.2) * 10) / 10)
    b.perimeters.cintura = Math.round((b.perimeters.cintura - rnd() * 1.2 + 0.3) * 10) / 10
    b.bioFatPct = Math.round((b.bioFatPct - rnd() * 0.8 + 0.2) * 10) / 10
    const values = { weightKg: b.weightKg, heightCm: b.heightCm, perimeters: { ...b.perimeters } }
    if (protocol === 'pliegues') {
      values.skinfolds = { ...b.skinfolds }
      values.diameters = { humero: Math.round((6 + (b.heightCm - 155) / 40) * 10) / 10, femur: Math.round((8.6 + (b.heightCm - 155) / 30) * 10) / 10, muneca: Math.round((5 + (b.heightCm - 155) / 60) * 10) / 10 }
    }
    if (protocol === 'bioimpedancia') values.bioFatPct = b.bioFatPct
    const m = {
      id: `med-${pad(k + 1, 3)}`, groupId: `med-${pad(k + 1, 3)}`, version: 1, status: 'vigente', supersedes: null, supersededBy: null,
      patientId: a.patientId, appointmentId: a.id, takenAt: at(new Date(a.start).getTime() + 20 * MIN), protocol,
      units: { peso: 'kg', talla: 'cm', pliegues: 'mm', perimetros: 'cm', grasa: '%' },
      values, authorId: proUser[a.professionalId], createdAt: at(new Date(a.start).getTime() + 25 * MIN),
      selfReported: s.modality === 'online', correctionReason: null, rev: 1,
    }
    m.derived = deriveMeasurement(m)
    return m
  })

  /* ── Historia clínica (versionada) y notas internas ── */
  const firstVisits = appointments.filter((a) => a.status === 'Atendido' && svc[a.serviceId].kind === 'primera')
  const history = firstVisits.map((a, k) => {
    const p = patients.find((x) => x.id === a.patientId)
    return {
      id: `his-${pad(k + 1, 3)}`, patientId: p.id, version: 1, status: 'vigente', authorId: proUser[a.professionalId], createdAt: at(new Date(a.start).getTime() + 40 * MIN),
      content: {
        clinica: `${p.kind === 'cli' ? (p.objective.includes('hipotiroidismo') ? 'Hipotiroidismo en tratamiento.' : p.objective.includes('diabetes') ? 'Diabetes tipo 2.' : p.objective.includes('hipertensión') ? 'Hipertensión arterial.' : 'Sobrepeso.') : 'Sin antecedentes relevantes.'} ` +
          `Medicación: ${p.kind === 'cli' ? 'según indicación de su médico de cabecera' : 'no refiere'}. Alergias: ${k % 7 === 3 ? 'intolerancia a la lactosa' : 'no refiere'}. (Datos de ejemplo.)`,
        alimentaria: 'Desayuna en casa, almuerza en el trabajo o la facultad. Cena tarde los días de entrenamiento. Hidratación irregular.',
        deportiva: `${p.sport}. Objetivo: ${p.objective}.${p.season ? ` Período actual: ${p.season}.` : ''}`,
        entrenamiento: p.sport === 'Caminata' || p.kind === 'cli' ? '3 sesiones semanales de actividad moderada, 45 minutos.' : `${p.sport}: 5 a 6 sesiones semanales, 1 de fuerza en gimnasio.`,
      },
      rev: 1,
    }
  })
  const notes = firstVisits.slice(0, 12).map((a, k) => ({
    id: `not-${pad(k + 1, 3)}`, patientId: a.patientId, authorId: proUser[a.professionalId], createdAt: at(new Date(a.start).getTime() + 45 * MIN),
    text: ['Revisar adherencia en el próximo control.', 'Consultar con dirección si conviene pedir análisis.', 'Le cuesta sostener el desayuno los días de doble turno.', 'Comentó estrés por exámenes.'][k % 4],
    internal: true,
  }))

  /* ── Planes (30): una sola versión vigente por paciente ── */
  const plans = []
  let pl = 0
  const planFor = (p, version, status, createdMs, publishedMs) => ({
    id: `plan-${pad(++pl, 3)}`, patientId: p.id, version, status,
    title: p.season ? `Plan ${({ pretemporada: 'de pretemporada', competencia: 'de competencia', transicion: 'de transición' })[p.season]} · ${p.sport}` : `Plan alimentario · ${p.objective}`,
    season: p.season,
    patientMessage: 'Este plan lo armamos juntos para tu objetivo. Cualquier duda, escribinos.',
    // Valores de ejemplo que decide el profesional (el sistema no los calcula).
    kcal: p.kind === 'cli' ? 1700 + version * 50 : 2400 + ((pl * 70) % 900),
    proteinGkg: p.kind === 'cli' ? 1.2 : [1.6, 1.8, 2.0][pl % 3],
    choGkg: p.kind === 'cli' ? 3 : [5, 6, 7][pl % 3],
    meals: [
      { name: 'Desayuno', time: '07:30', description: 'Lácteo o bebida vegetal fortificada, fruta y cereal integral.' },
      { name: 'Almuerzo', time: '13:00', description: 'Mitad del plato verduras, un cuarto proteína, un cuarto cereal o legumbre.' },
      { name: 'Antes de entrenar', time: '17:00', description: 'Colación liviana 2 a 3 horas antes: fruta y pan o tostadas.' },
      { name: 'Después de entrenar', time: '20:00', description: 'Recuperación con carbohidratos y proteína dentro de las 2 horas.' },
      { name: 'Cena', time: '21:30', description: 'Verduras, proteína y una porción de cereal según la sesión del día.' },
    ],
    sections: null,
    authorId: proUser[p.professionalId], createdAt: at(createdMs), publishedAt: publishedMs ? at(publishedMs) : null, archivedAt: null, reviewReason: null, rev: 1,
  })
  const withSecond = []
  for (const p of patients) {
    const first = firstVisits.find((a) => a.patientId === p.id)
    if (!first) continue
    const t = new Date(first.start).getTime() + 2 * DAY
    const control = appointments.find((a) => a.patientId === p.id && a.status === 'Atendido' && a.start > first.start)
    if (control && withSecond.length < 6 && p.id !== tomas.id) {
      withSecond.push(p.id)
      const t2 = new Date(control.start).getTime() + DAY
      if (withSecond.length === 6) {
        plans.push(planFor(p, 1, 'Publicado', t - DAY, t))
        plans.push(planFor(p, 2, 'Borrador', t2, null))
      } else {
        const h = planFor(p, 1, 'Histórico', t - DAY, t); h.archivedAt = at(t2); plans.push(h)
        plans.push(planFor(p, 2, 'Publicado', t2 - HOUR, t2))
      }
    } else {
      plans.push(planFor(p, 1, 'Publicado', t - DAY, t))
    }
  }
  for (const id of ['pac-07', 'pac-12']) {
    const cur = plans.find((x) => x.patientId === id && x.status === 'Publicado')
    if (cur) { cur.status = 'A revisar'; cur.reviewReason = 'Cambio de período de temporada a Transición' }
  }

  /* ── Solicitudes ── */
  // 12 solicitudes en todos los estados: 4 Nueva, 3 Vencida, 2 Contactada, 2 Agendada, 1 Descartada.
  const requests = REQUEST_OPEN.map(([name, sport, message, serviceLine, modality, timeSlot, hoursAgo], k) => ({
    id: `sol-${pad(k + 1, 3)}`, name, phone: `11${pad(55510200 + k * 7, 8)}`, email: null, sport, serviceLine, timeSlot, objective: message, modality, message,
    createdAt: at(anchorMs - hoursAgo * HOUR - k * 7 * MIN), status: 'Nueva', respondedAt: null, respondedBy: null, patientId: null, discardReason: null, contactNote: null, rev: 1,
  }))
  const answered = [
    [tomas, 'Agendada', 3, 4, null, null, 'deportiva', 'tarde'],
    [patients[1], 'Agendada', 3, 30, null, null, 'deportiva', 'ultima'],
    [null, 'Contactada', 2, 3, 'Martín Vera', 'Pádel', 'deportiva', 'manana'],
    [null, 'Contactada', 4, 28, 'Noelia Paz', 'Running', 'online', 'ultima'],
    [null, 'Descartada', 9, 2, 'Esteban Gil', 'Fisicoculturismo', 'deportiva', 'sabado'],
  ]
  answered.forEach(([p, status, daysBefore, responseHours, altName, altSport, serviceLine, timeSlot], k) => {
    const firstAppt = p ? appointments.find((a) => a.patientId === p.id) : null
    const created = firstAppt ? new Date(firstAppt.bookedAt).getTime() - daysBefore * DAY : anchorMs - daysBefore * DAY - 5 * HOUR
    requests.push({
      id: `sol-${pad(8 + k, 3)}`, name: p ? p.name : altName, phone: p ? p.phone : `11${pad(55520300 + k * 11, 8)}`, email: null,
      sport: p ? p.sport : altSport, serviceLine, timeSlot, objective: p ? p.objective : 'Consulta general', modality: serviceLine === 'online' ? 'online' : 'presencial',
      message: p ? p.objective : 'Quiero información sobre la primera consulta',
      createdAt: at(created), status, respondedAt: at(created + responseHours * HOUR), respondedBy: 'u-rec',
      patientId: p ? p.id : null, discardReason: status === 'Descartada' ? 'Busca un servicio que el consultorio no ofrece' : null,
      contactNote: status === 'Contactada' ? 'Le enviamos los horarios por WhatsApp, espera confirmar.' : null, rev: status === 'Agendada' ? 3 : 2,
    })
  })

  /* ── Accesos: interconsultas y registro de aperturas ── */
  const shares = [
    { id: 'sh-001', patientId: 'pac-09', fromProfessionalId: 'pro-1', toProfessionalId: 'pro-2', reason: 'Interconsulta: alimentación basada en plantas', createdAt: at(anchorMs - 5 * DAY), expiresAt: at(anchorMs + 2 * DAY), revokedAt: null, createdBy: 'u-pro1' }, // vence en 2 días
    { id: 'sh-002', patientId: 'pac-12', fromProfessionalId: 'pro-2', toProfessionalId: 'pro-1', reason: 'Interconsulta: periodización en running', createdAt: at(anchorMs - 20 * DAY), expiresAt: at(anchorMs - 13 * DAY), revokedAt: null, createdBy: 'u-pro2' },
  ]
  const accessLog = [
    { id: 'acc-001', patientId: 'pac-09', userId: 'u-pro2', at: at(anchorMs - 4 * DAY), via: 'interconsulta', shareId: 'sh-001' },
    { id: 'acc-002', patientId: 'pac-12', userId: 'u-pro1', at: at(anchorMs - 18 * DAY), via: 'interconsulta', shareId: 'sh-002' },
    { id: 'acc-003', patientId: 'pac-01', userId: 'u-pro1', at: at(anchorMs - 7 * DAY), via: 'asignado', shareId: null },
  ]

  /* ── Seguimiento online de los pacientes que se atienden a distancia ── */
  const followups = []
  for (const p of patients.filter((x) => x.onlineOnly)) {
    const past = appointments.filter((a) => a.patientId === p.id && a.status === 'Atendido')
    past.forEach((a, k) => {
      const t = new Date(a.start).getTime()
      followups.push({ id: `seg-${pad(followups.length + 1, 3)}`, patientId: p.id, kind: 'videollamada', date: at(t), text: k === 0 ? 'Primera consulta por videollamada. Peso y talla autorreportados.' : 'Control por videollamada.',
        link: a.videoLink, appointmentId: a.id, planId: null, authorId: proUser[a.professionalId], createdAt: at(t + 40 * MIN) })
      if (k === 0) followups.push({ id: `seg-${pad(followups.length + 1, 3)}`, patientId: p.id, kind: 'plan_enviado', date: at(t + 2 * DAY), text: 'Se envió el plan para descargar desde el portal.', link: null, appointmentId: null, planId: null, authorId: proUser[a.professionalId], createdAt: at(t + 2 * DAY) })
      followups.push({ id: `seg-${pad(followups.length + 1, 3)}`, patientId: p.id, kind: 'nota', date: at(t + 7 * DAY), text: 'Seguimiento remoto: cuenta que sostiene el desayuno y la hidratación en las salidas largas.', link: null, appointmentId: null, planId: null, authorId: proUser[a.professionalId], createdAt: at(t + 7 * DAY) })
    })
  }

  /* ── Comandos de antecedentes (5 aplicados + 1 rechazado) y sus eventos ── */
  const c0 = new Date(appointments.find((a) => a.patientId === tomas.id).bookedAt).getTime() - DAY
  const tomasSteps = [
    ['patient.create', { name: tomas.name, phone: '1155500000' }, null, { name: tomas.name, phone: '1155500000' }, 'Alta del paciente desde la solicitud sol-008'],
    ['patient.update', { sport: 'Rugby', objective: tomas.objective }, { sport: null, objective: null }, { sport: 'Rugby', objective: tomas.objective }, 'Deporte y objetivo cargados'],
    ['patient.set_season', { season: 'pretemporada' }, { season: null }, { season: 'pretemporada' }, 'Período de temporada inicial'],
    ['patient.assign', { professionalId: 'pro-1' }, { professionalId: null }, { professionalId: 'pro-1' }, 'Asignado a Lic. Camila Ibarra'],
    ['patient.update', { phone: tomas.phone }, { phone: '1155500000' }, { phone: tomas.phone }, 'Corrección de celular'],
  ]
  const commands = []
  const events = []
  tomasSteps.forEach(([type, data, before, after, effect], k) => {
    const id = `cmd-seed-${k + 1}`
    const t = at(c0 + k * 10 * MIN)
    const actorId = k === 3 ? 'u-dir' : 'u-rec'
    commands.push({ id, type, entity: 'patient', entityId: tomas.id, actorId, at: t, expectedRev: k, data, fingerprint: fingerprint({ type, entityId: tomas.id, expectedRev: k, data, actorId }), status: 'aplicado', result: { entityId: tomas.id, rev: k + 1 }, error: null, eventIds: [`evt-seed-${k + 1}`], seed: true })
    events.push({ id: `evt-seed-${k + 1}`, commandId: id, type, entity: 'patient', entityId: tomas.id, actorId, at: t, before, after, effect, reason: k === 4 ? 'El celular cargado en la solicitud tenía un dígito mal' : null, revFrom: k, revTo: k + 1 })
  })
  const firstTomas = appointments.find((a) => a.patientId === tomas.id)
  const rejectedData = { patientId: tomas.id, serviceId: 's-prim-dep', professionalId: 'pro-1', start: firstTomas.start }
  commands.push({ id: 'cmd-seed-6', type: 'appointment.book', entity: 'appointment', entityId: null, actorId: 'u-rec', at: at(new Date(firstTomas.bookedAt).getTime() + 5 * MIN), expectedRev: null, data: rejectedData,
    fingerprint: fingerprint({ type: 'appointment.book', entityId: null, expectedRev: null, data: rejectedData, actorId: 'u-rec' }), status: 'rechazado', result: null,
    error: { code: 'PRO_BUSY', message: 'Ese bloque se ocupó recién para este profesional. Elegí otro horario.' }, eventIds: [], seed: true })

  /* ── Cierre de caja y propuestas ── */
  const cobros = movements.filter((m) => m.kind === 'cobro')
  const closureDay = startOfDay(new Date(cobros[9].at).getTime())
  const dayCobros = cobros.filter((m) => startOfDay(new Date(m.at).getTime()) === closureDay && !m.voided)
  const closures = [{
    id: 'cie-001', date: at(closureDay), movementIds: dayCobros.map((m) => m.id), count: dayCobros.length,
    total: dayCobros.reduce((s, m) => s + m.amount, 0), closedBy: 'u-rec', closedAt: at(closureDay + 20 * HOUR), rev: 1, adjustments: [],
  }]
  const proposals = [
    { id: 'prop-001', type: 'price.change', entity: 'service', entityId: 's-bio', baseRev: 1, baseRecordId: 'pr-s-bio-base',
      changes: { amount: { from: 25000, to: 27000 }, validFrom: at(addDays(today, 20)) }, reason: 'Actualización del costo de mantenimiento del equipo',
      createdBy: 'u-rec', createdAt: at(anchorMs - DAY), status: 'pendiente', decidedBy: null, decidedAt: null, decisionNote: null },
    { id: 'prop-002', type: 'patient.reassign', entity: 'patient', entityId: 'pac-17', baseRev: 1, baseRecordId: 'pac-17',
      changes: { professionalId: { from: 'pro-1', to: 'pro-2' } }, reason: 'Quiere probar un plan basado en plantas',
      createdBy: 'u-pro1', createdAt: at(anchorMs - 6 * DAY), status: 'rechazada', decidedBy: 'u-dir', decidedAt: at(anchorMs - 5 * DAY), decisionNote: 'Primero lo charlamos en el próximo control; se puede pedir interconsulta.' },
    { id: 'prop-003', type: 'closure.adjust', entity: 'closure', entityId: 'cie-001', baseRev: 1, baseRecordId: 'cie-001',
      changes: { amount: -2000, concept: 'Diferencia de caja: faltante en efectivo' }, reason: 'El arqueo del día dio $2.000 menos que el cierre',
      createdBy: 'u-rec', createdAt: at(closureDay + 21 * HOUR), status: 'pendiente', decidedBy: null, decidedAt: null, decisionNote: null },
  ]

  return {
    meta: { schema: 1, dbRev: 1, anchor: at(anchorMs), seededAt: at(anchorMs), updatedAt: at(anchorMs), business: 'Pulso Nutrición Deportiva' },
    settings: { cancelFreeHours: 24, lateFeePct: 50, depositPct: 50, shareDays: 7, followUpDays: 60, rev: 1 },
    users, professionals: PROFESSIONALS.map((p) => ({ ...p, rev: 1 })), rooms: ROOMS, services: SERVICES.map((s) => ({ ...s, active: true, rev: 1 })), prices, blocks,
    patients: patients.map(({ kind, ...p }) => p),
    requests, appointments, movements, measurements, history, notes, plans,
    shares, accessLog, commands, events, proposals, closures, followups,
  }
}
