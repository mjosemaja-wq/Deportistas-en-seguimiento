import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { clock, HOUR, DAY, addDays, startOfDay } from '../engine/clock.js'
import { useStorage, createMemoryStorage, getState, setSessionUserId, DomainError } from './store.js'
import { execute, setFaultHook } from './commands.js'
import { listPatients, listRequests, publicServices, freeSlots } from './queries.js'
import { login } from './auth.js'
import { depositRequired, findConflicts, occupies } from '../engine/rules.js'

const NOW = new Date(2026, 11, 7, 10, 0).getTime() // lunes
const as = (userId) => setSessionUserId(userId)
const expectError = (fn, code) => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(DomainError); expect(e.code).toBe(code); return e }
  throw new Error(`Se esperaba el error ${code}`)
}
const snapshot = () => JSON.stringify(getState())
const firstNew = () => getState().requests.find((r) => r.status === 'Nueva')

/** Próximo horario libre para pro-1 en el primer día hábil siguiente. */
function nextSlot(serviceId = 's-prim-dep', professionalId = 'pro-1') {
  for (let d = 1; d < 10; d++) {
    const slots = freeSlots(getState(), { serviceId, professionalId, dayMs: addDays(startOfDay(NOW), d), nowMs: NOW })
    if (slots.length) return new Date(slots[0]).toISOString()
  }
  throw new Error('sin horario')
}
const convertCmd = (req, id = 'cmd-conv-1', start = nextSlot()) => ({
  id, type: 'request.convert', entityId: req.id, expectedRev: req.rev,
  data: { patient: { name: req.name, phone: req.phone, sport: req.sport, objective: 'Plan de prueba', season: 'pretemporada', professionalId: 'pro-1' }, appointment: { serviceId: 's-prim-dep', start } },
})

beforeEach(() => {
  clock.set(NOW)
  useStorage(createMemoryStorage())
  setFaultHook(null)
})
afterEach(() => clock.reset())

describe('semilla', () => {
  it('trae los registros pedidos y sin superposiciones', () => {
    const db = getState()
    expect(db.patients).toHaveLength(24)
    expect(db.appointments).toHaveLength(70)
    expect(db.measurements).toHaveLength(40)
    expect(db.plans).toHaveLength(30)
    const cobros = db.movements.filter((m) => m.kind === 'cobro')
    expect(cobros).toHaveLength(45)
    expect(cobros.map((c) => c.receiptNo).sort()[0]).toBe('0001')
    expect(db.users.map((u) => u.role).sort()).toEqual(['direccion', 'paciente', 'paciente', 'profesional', 'profesional', 'recepcion'])
    for (const a of db.appointments.filter(occupies)) {
      const c = findConflicts(db.appointments, a)
      expect(c.professional, `choque de profesional en ${a.id}`).toBeNull()
      expect(c.room, `choque de consultorio en ${a.id}`).toBeNull()
    }
    const perPatient = {}
    for (const p of db.plans.filter((x) => ['Publicado', 'A revisar'].includes(x.status))) perPatient[p.patientId] = (perPatient[p.patientId] || 0) + 1
    expect(Math.max(...Object.values(perPatient))).toBe(1)
  })
  it('12 solicitudes en todos los estados y una interconsulta activa que vence en 2 días', () => {
    const db = getState()
    expect(db.requests).toHaveLength(12)
    const u = db.users.find((x) => x.id === 'u-rec')
    const states = new Set(listRequests(db, u, NOW).map((r) => r.displayStatus))
    expect([...states].sort()).toEqual(['Agendada', 'Contactada', 'Descartada', 'Nueva', 'Vencida'])
    const active = db.shares.filter((s) => new Date(s.expiresAt).getTime() > NOW)
    expect(active).toHaveLength(1)
    expect(new Date(active[0].expiresAt).getTime() - NOW).toBe(2 * DAY)
    expect(db.patients.every((p) => /^\d{10}$/.test(p.phone))).toBe(true)
  })
  it('caso de aceptación: el jugador tiene dos ausencias seguidas y el próximo turno exige seña', () => {
    const db = getState()
    expect(depositRequired(db.appointments, 'pac-01')).toBe(true)
    const next = db.appointments.find((a) => a.patientId === 'pac-01' && a.status === 'Reservado')
    expect(next.requiresDeposit).toBe(true)
  })
  it('comandos de antecedentes: 5 aplicados con revisiones consecutivas y 1 rechazado sin evento', () => {
    const db = getState()
    const seed = db.commands.filter((c) => c.seed)
    expect(seed.filter((c) => c.status === 'aplicado').map((c) => c.expectedRev)).toEqual([0, 1, 2, 3, 4])
    const rejected = seed.find((c) => c.status === 'rechazado')
    expect(db.events.some((e) => e.commandId === rejected.id)).toBe(false)
    expect(db.patients.find((p) => p.id === 'pac-01').rev).toBe(5)
  })
})

describe('registro y permisos', () => {
  it('el registro público siempre crea un paciente aunque se mande otro rol', () => {
    const r = execute({ id: 'cmd-reg', type: 'auth.register', data: { name: 'Prueba Uno', email: 'nuevo@demo.ar', password: 'clave1234', role: 'direccion' } })
    const db = getState()
    expect(db.users.find((u) => u.id === r.userId).role).toBe('paciente')
    expect(db.patients.find((p) => p.id === r.patientId).userId).toBe(r.userId)
  })
  it('el ingreso valida contraseña', () => {
    expectError(() => login('tomas@demo.ar', 'otra'), 'BAD_CREDENTIALS')
    expect(login('tomas@demo.ar', 'demo1234').role).toBe('paciente')
  })
  it('recepción no ve historia; paciente solo se ve a sí mismo; profesional solo asignados o compartidos', () => {
    const db = getState()
    const u = (id) => db.users.find((x) => x.id === id)
    expect(listPatients(db, u('u-pac1'), NOW).map((p) => p.id)).toEqual(['pac-01'])
    const pro1 = listPatients(db, u('u-pro1'), NOW)
    expect(pro1.every((p) => p.professionalId === 'pro-1' || p.viaShare)).toBe(true)
    const pro2 = listPatients(db, u('u-pro2'), NOW)
    expect(pro2.find((p) => p.id === 'pac-09')?.viaShare).toBe(true) // interconsulta vigente
    expect(pro1.some((p) => p.id === 'pac-12')).toBe(false) // interconsulta vencida
    expect(listRequests(db, u('u-pac1'), NOW)).toEqual([])
    expect(listRequests(db, u('u-pro1'), NOW)).toEqual([])
  })
  it('la solicitud valida celular de 10 dígitos, nombre completo y modalidad posible, sin escribir nada', () => {
    const snap = snapshot()
    const e = expectError(() => execute({ id: 'cmd-bad', type: 'request.create', data: { serviceLine: 'antropometria', modality: 'online', timeSlot: 'manana', name: 'Ana', phone: '15 1234', sport: 'Hockey', consent: true } }), 'VALIDATION')
    expect(Object.keys(e.details.fields).sort()).toEqual(['modality', 'name', 'phone'])
    // el rechazo queda registrado como comando rechazado, pero no se crea ninguna solicitud
    expect(getState().requests).toHaveLength(JSON.parse(snap).requests.length)
  })
  it('un paciente no puede ejecutar operaciones de recepción', () => {
    as('u-pac1')
    const req = firstNew()
    expectError(() => execute({ id: 'cmd-x', type: 'request.contact', entityId: req.id, expectedRev: req.rev }), 'FORBIDDEN')
  })
  it('la vista pública de prestaciones expone solo nombre, duración, modalidad y precio', () => {
    const rows = publicServices(getState(), NOW)
    expect(Object.keys(rows[0]).sort()).toEqual(['duration', 'modality', 'name', 'price'])
  })
})

describe('consistencia de comandos', () => {
  it('mismo id y mismos datos: un solo efecto y el mismo resultado', () => {
    as('u-rec')
    const req = firstNew()
    const cmd = convertCmd(req)
    const r1 = execute(cmd)
    const before = getState().appointments.length
    const r2 = execute(cmd)
    expect(r2.replayed).toBe(true)
    expect(r2.appointmentId).toBe(r1.appointmentId)
    expect(getState().appointments.length).toBe(before)
    expect(getState().patients.filter((p) => p.id === r1.patientId)).toHaveLength(1)
  })
  it('mismo id con otros datos: conflicto sin escrituras', () => {
    as('u-rec')
    const req = firstNew()
    execute(convertCmd(req))
    const snap = snapshot()
    const changed = convertCmd(req)
    changed.data.patient.objective = 'Otro objetivo'
    expectError(() => execute(changed), 'IDEMPOTENCY_CONFLICT')
    expect(snapshot()).toBe(snap)
  })
  it('revisión desactualizada: rechaza y conserva el estado confirmado', () => {
    as('u-rec')
    const req = firstNew()
    execute({ id: 'cmd-c1', type: 'request.contact', entityId: req.id, expectedRev: req.rev })
    const stateBefore = getState().requests.find((r) => r.id === req.id)
    const e = expectError(() => execute({ id: 'cmd-c2', type: 'request.discard', entityId: req.id, expectedRev: req.rev, data: { reason: 'duplicada' } }), 'STALE_REVISION')
    expect(e.message).toMatch(/revisión/)
    expect(getState().requests.find((r) => r.id === req.id)).toEqual(stateBefore)
  })
  it('dos sesiones por el mismo bloque: solo una reserva, la otra recibe conflicto', () => {
    as('u-rec')
    const reqs = getState().requests.filter((r) => r.status === 'Nueva')
    const start = nextSlot()
    execute(convertCmd(reqs[0], 'cmd-a', start))
    const countBefore = getState().patients.length
    const e = expectError(() => execute(convertCmd(reqs[1], 'cmd-b', start)), 'PRO_BUSY')
    expect(e.message).toMatch(/Elegí otro horario/)
    expect(getState().patients.length).toBe(countBefore) // tampoco quedó el paciente a medias
    expect(getState().requests.find((r) => r.id === reqs[1].id).status).toBe('Nueva')
  })
  it('error a mitad del procedimiento: no queda paciente, turno, cambio de estado ni evento', () => {
    as('u-rec')
    const req = firstNew()
    const snap = snapshot()
    setFaultHook((step) => step === 'after-appointment')
    expectError(() => execute(convertCmd(req, 'cmd-fault')), 'FAULT_INJECTED')
    expect(snapshot()).toBe(snap)
    setFaultHook(null)
    const ok = execute(convertCmd(req, 'cmd-fault')) // el reintento con el mismo id funciona
    expect(ok.appointmentId).toBeTruthy()
  })
  it('una solicitud sin respuesta vence a las 24 h', () => {
    as('u-rec')
    const db = getState()
    const u = db.users.find((x) => x.id === 'u-rec')
    const req = execute({ id: 'cmd-new', type: 'request.create', data: { serviceLine: 'deportiva', modality: 'presencial', timeSlot: 'tarde', name: 'Nueva Persona', phone: '+54 9 11 5000-0000', sport: 'Running', consent: true } })
    expect(getState().requests.find((r) => r.id === req.entityId).phone).toBe('1150000000')
    expect(listRequests(getState(), u, NOW).find((r) => r.id === req.entityId).displayStatus).toBe('Nueva')
    expect(listRequests(getState(), u, NOW + 24 * HOUR).find((r) => r.id === req.entityId).displayStatus).toBe('Vencida')
    expect(listRequests(getState(), u, NOW + DAY).length).toBeGreaterThan(0)
  })
})
