import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { clock, DAY } from '../engine/clock.js'
import { useStorage, createMemoryStorage, getState, setSessionUserId, DomainError } from './store.js'
import { execute, setFaultHook } from './commands.js'
import { chartView, portalClinical, listPatients } from './queries.js'

const NOW = new Date(2026, 11, 7, 10, 0).getTime()
let seq = 0
const run = (type, data = {}, entityId, expectedRev) => execute({ id: `c-${++seq}`, type, data, entityId, expectedRev })
const expectError = (fn, code) => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(DomainError); expect(e.code).toBe(code); return e }
  throw new Error(`Se esperaba ${code}`)
}
const db = () => getState()
const user = (id) => db().users.find((u) => u.id === id)
const snap = () => JSON.stringify(getState())
const currentPlan = (pid) => db().plans.find((p) => p.patientId === pid && ['Publicado', 'A revisar'].includes(p.status))

beforeEach(() => {
  clock.set(NOW)
  useStorage(createMemoryStorage())
  setFaultHook(null)
  setSessionUserId('u-pro1') // Lic. Camila Ibarra: asignada a Tomás (pac-01), con certificación
})
afterEach(() => clock.reset())

/* Fixture aislada del caso de dominio: una medición de ejemplo con el peso mal cargado. */
function fixtureWrongKg() {
  const r = run('measurement.add', {
    patientId: 'pac-01', protocol: 'pliegues', takenAt: new Date(NOW - 2 * 3600e3).toISOString(),
    values: { weightKg: 87.0, heightCm: 182, skinfolds: { triceps: 9, subescapular: 11, supraespinal: 8, abdominal: 14, muslo: 13, pantorrilla: 7 }, perimeters: { cintura: 84, cadera: 99 } },
  })
  return db().measurements.find((m) => m.id === r.entityId)
}

describe('caso de dominio: medición versionada sin prescripción automática', () => {
  it('corregir el peso de 87,0 a 78,0 kg deja ambas versiones identificadas y no reemplaza el plan', () => {
    const v1 = fixtureWrongKg()
    const planBefore = JSON.stringify(currentPlan('pac-01'))
    const plansCount = db().plans.length
    const movesBefore = JSON.stringify(db().movements)
    const notesCount = db().notes.length
    const r = run('measurement.correct', { reason: 'Se tipeó 87 en lugar de 78 kg', values: { ...v1.values, weightKg: 78.0 } }, v1.id, 1)
    const old = db().measurements.find((m) => m.id === v1.id)
    const v2 = db().measurements.find((m) => m.id === r.entityId)
    expect(old.status).toBe('corregida')
    expect(old.supersededBy).toBe(v2.id)
    expect(old.values.weightKg).toBe(87) // el valor original se conserva
    expect(v2).toMatchObject({ version: 2, status: 'vigente', supersedes: v1.id, groupId: v1.groupId, correctionReason: 'Se tipeó 87 en lugar de 78 kg' })
    expect(v2.values.weightKg).toBe(78)
    expect(v2.derived.bmi).toBe(23.5) // recalculado en la base
    expect(old.derived.bmi).toBe(26.3)
    expect(v2.takenAt).toBe(v1.takenAt) // misma fecha de toma, otra versión
    // sin efectos colaterales: el plan aceptado, los cobros y las notas quedan iguales
    expect(JSON.stringify(currentPlan('pac-01'))).toBe(planBefore)
    expect(db().plans.length).toBe(plansCount)
    expect(JSON.stringify(db().movements)).toBe(movesBefore)
    expect(db().notes.length).toBe(notesCount)
    // el evento guarda estado anterior, nuevo y motivo
    const evt = db().events.find((e) => e.entityId === v2.id && e.type === 'measurement.correct')
    expect(evt.before.values.weightKg).toBe(87)
    expect(evt.after.values.weightKg).toBe(78)
    expect(evt.reason).toMatch(/87/)
  })

  it('corregir una versión ya corregida se rechaza y conserva el estado confirmado', () => {
    const v1 = fixtureWrongKg()
    run('measurement.correct', { reason: 'Peso mal tipeado', values: { ...v1.values, weightKg: 78 } }, v1.id, 1)
    const s = snap()
    const e = expectError(() => run('measurement.correct', { reason: 'Otro intento', values: { ...v1.values, weightKg: 79 } }, v1.id, 1), 'STALE_REVISION')
    expect(e.message).toMatch(/corregida/)
    expect(JSON.stringify(JSON.parse(snap()).measurements)).toBe(JSON.stringify(JSON.parse(s).measurements))
  })

  it('el portal muestra solo la versión vigente, marcada como corregida, con su diferencia', () => {
    const v1 = fixtureWrongKg()
    run('measurement.correct', { reason: 'Peso mal tipeado', values: { ...v1.values, weightKg: 78 } }, v1.id, 1)
    const p = portalClinical(db(), user('u-pac1'))
    const last = p.series[p.series.length - 1]
    expect(p.series.some((m) => m.id === v1.id)).toBe(false)
    expect(last.values.weightKg).toBe(78)
    expect(last.corrected).toBe(true)
    expect(typeof last.diff.weightKg).toBe('number')
  })

  it('valida rangos y unidades, y la antropometría con pliegues exige certificación', () => {
    const e = expectError(() => run('measurement.add', { patientId: 'pac-01', protocol: 'basica', values: { weightKg: 780, heightCm: 182 } }), 'VALIDATION')
    expect(e.details.fields.weightKg).toMatch(/fuera del rango/)
    setSessionUserId('u-dir')
    expectError(() => run('measurement.add', { patientId: 'pac-04', protocol: 'pliegues', values: { weightKg: 80, heightCm: 170, skinfolds: { triceps: 10, subescapular: 10, supraespinal: 10, abdominal: 10, muslo: 10, pantorrilla: 10 } } }), 'CERT_REQUIRED')
  })
})

describe('planes', () => {
  it('caso de aceptación: el cambio a competencia deja el plan «A revisar», el portal lo sigue mostrando y publicar uno nuevo lo pasa a histórico', () => {
    const before = currentPlan('pac-01')
    const p = db().patients.find((x) => x.id === 'pac-01')
    run('patient.set_season', { season: 'competencia' }, 'pac-01', p.rev)
    expect(currentPlan('pac-01')).toMatchObject({ id: before.id, status: 'A revisar' })
    expect(portalClinical(db(), user('u-pac1')).plan).toMatchObject({ id: before.id, status: 'A revisar' })
    const draft = run('plan.save_draft', { patientId: 'pac-01', title: 'Plan de competencia · Rugby', season: 'competencia', kcal: 3100, proteinGkg: 1.8, choGkg: 6, meals: [{ name: 'Desayuno', time: '08:00', description: 'Avena con leche y fruta.' }] })
    expect(portalClinical(db(), user('u-pac1')).plan.id).toBe(before.id) // el borrador no llega al portal
    run('plan.publish', {}, draft.entityId, draft.rev)
    const plans = db().plans.filter((x) => x.patientId === 'pac-01')
    expect(plans.filter((x) => ['Publicado', 'A revisar'].includes(x.status))).toHaveLength(1)
    expect(plans.find((x) => x.id === before.id).status).toBe('Histórico')
    expect(portalClinical(db(), user('u-pac1')).plan).toMatchObject({ id: draft.entityId, status: 'Publicado', kcal: 3100 })
  })

  it('error a mitad de publicar: la versión anterior no queda histórica ni se publica el borrador', () => {
    const draft = run('plan.save_draft', { patientId: 'pac-01', title: 'Plan nuevo', kcal: 3000, proteinGkg: 1.8, choGkg: 6, meals: [{ name: 'Cena', time: '21:00', description: 'Verduras y proteína.' }] })
    const s = snap()
    setFaultHook((step) => step === 'after-archive')
    expectError(() => run('plan.publish', {}, draft.entityId, draft.rev), 'FAULT_INJECTED')
    expect(snap()).toBe(s)
  })

  it('historia por secciones con versiones: una revisión desactualizada se rechaza', () => {
    const cur = db().history.find((h) => h.patientId === 'pac-01' && h.status === 'vigente')
    run('history.save', { patientId: 'pac-01', content: { ...cur.content, alimentaria: 'Agrega una colación a media mañana.' } }, undefined, cur.version)
    const e = expectError(() => run('history.save', { patientId: 'pac-01', content: { clinica: 'x' } }, undefined, cur.version), 'STALE_REVISION')
    expect(e.message).toMatch(/versión/)
    const versions = db().history.filter((h) => h.patientId === 'pac-01')
    expect(versions.map((h) => h.status).sort()).toEqual(['histórica', 'vigente'])
  })
})

describe('accesos y RLS', () => {
  it('un profesional abre solo fichas asignadas; cada apertura queda registrada', () => {
    const logs = db().accessLog.length
    run('chart.open', {}, 'pac-01')
    expect(db().accessLog.length).toBe(logs + 1)
    expect(db().accessLog.at(-1)).toMatchObject({ patientId: 'pac-01', userId: 'u-pro1', via: 'asignado' })
    setSessionUserId('u-pro2') // Lic. Julieta Paz no tiene a Tomás
    expectError(() => run('chart.open', {}, 'pac-01'), 'FORBIDDEN')
    expect(chartView(db(), user('u-pro2'), 'pac-01', NOW)).toBeNull()
    expect(db().accessLog.length).toBe(logs + 1) // el intento rechazado no deja registro
    setSessionUserId('u-rec')
    expectError(() => run('chart.open', {}, 'pac-01'), 'FORBIDDEN')
    expect(chartView(db(), user('u-rec'), 'pac-01', NOW)).toBeNull()
  })

  it('interconsulta: lectura hasta el vencimiento a los 7 días, sin escritura', () => {
    run('share.create', { patientId: 'pac-01', toProfessionalId: 'pro-2', reason: 'Opinión sobre alimentación basada en plantas' })
    setSessionUserId('u-pro2')
    const r = run('chart.open', {}, 'pac-01')
    expect(r).toMatchObject({ level: 'lectura', via: 'interconsulta' })
    expectError(() => run('note.add', { patientId: 'pac-01', text: 'Intento de nota' }), 'READ_ONLY')
    clock.set(NOW + 7 * DAY + 1)
    expectError(() => run('chart.open', {}, 'pac-01'), 'FORBIDDEN')
  })

  it('caso de aceptación: la dirección recibe la ficha por interconsulta y su apertura queda registrada', () => {
    run('share.create', { patientId: 'pac-01', toProfessionalId: 'pro-dir', reason: 'Opinión de la dirección médica' })
    setSessionUserId('u-dir')
    run('chart.open', {}, 'pac-01')
    expect(db().accessLog.at(-1)).toMatchObject({ patientId: 'pac-01', userId: 'u-dir', via: 'interconsulta' })
  })

  it('un paciente no ve fichas, turnos ni mediciones de otro, y nunca ve notas internas', () => {
    run('note.add', { patientId: 'pac-01', text: 'NOTA-INTERNA-SECRETA' })
    const sofia = user('u-pac2')
    expect(chartView(db(), sofia, 'pac-01', NOW)).toBeNull()
    expect(listPatients(db(), sofia, NOW).map((p) => p.id)).toEqual(['pac-02'])
    const tomasPortal = JSON.stringify(portalClinical(db(), user('u-pac1')))
    expect(tomasPortal).not.toContain('NOTA-INTERNA-SECRETA')
    const sofiaPortal = portalClinical(db(), sofia)
    expect(sofiaPortal.series.every((m) => db().measurements.find((x) => x.id === m.id).patientId === 'pac-02')).toBe(true)
    setSessionUserId('u-pac2')
    expectError(() => run('chart.open', {}, 'pac-01'), 'FORBIDDEN')
    expectError(() => run('measurement.add', { patientId: 'pac-01', protocol: 'basica', values: { weightKg: 70, heightCm: 170 } }), 'FORBIDDEN')
  })

  it('solo dirección reasigna pacientes', () => {
    const p = db().patients.find((x) => x.id === 'pac-05')
    expectError(() => run('patient.assign', { professionalId: 'pro-2' }, p.id, p.rev), 'FORBIDDEN')
    setSessionUserId('u-dir')
    run('patient.assign', { professionalId: 'pro-2' }, p.id, p.rev)
    expect(db().patients.find((x) => x.id === 'pac-05').professionalId).toBe('pro-2')
  })
})
