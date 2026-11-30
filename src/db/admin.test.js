import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { clock, DAY, HOUR, startOfDay, addDays } from '../engine/clock.js'
import { CONFIG } from '../engine/catalog.js'
import { useStorage, createMemoryStorage, getState, setSessionUserId, DomainError } from './store.js'
import { execute } from './commands.js'
import { reports, incomeReport, responseReport, closuresView } from './reports.js'
import { runSelfTests } from './selftest.js'
import { cancellationFee } from '../engine/rules.js'

const NOW = new Date(2026, 11, 7, 10, 0).getTime()
let seq = 0
const run = (type, data = {}, entityId, expectedRev) => execute({ id: `a-${++seq}`, type, data, entityId, expectedRev })
const expectError = (fn, code) => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(DomainError); expect(e.code).toBe(code); return e }
  throw new Error(`Se esperaba ${code}`)
}
const db = () => getState()
const user = (id) => db().users.find((u) => u.id === id)

beforeEach(() => {
  clock.set(NOW)
  useStorage(createMemoryStorage())
  setSessionUserId('u-dir')
})
afterEach(() => clock.reset())

describe('reglas editables y personal', () => {
  it('las reglas cambian los cálculos nuevos, no los cargos ya registrados', () => {
    const chargesBefore = JSON.stringify(db().movements.filter((m) => m.kind === 'cargo'))
    run('settings.update', { cancelFreeHours: 48, lateFeePct: 30, depositPct: 50, shareDays: 10, followUpDays: 90 }, 'settings', 1)
    expect(CONFIG.cancelFreeHours).toBe(48)
    expect(cancellationFee({ start: NOW + 30 * HOUR, price: 40000 }, NOW)).toEqual({ late: true, fee: 12000 })
    expect(JSON.stringify(db().movements.filter((m) => m.kind === 'cargo'))).toBe(chargesBefore)
    expectError(() => run('settings.update', { lateFeePct: 150 }, 'settings', 2), 'VALIDATION')
  })

  it('solo dirección da de alta personal; el rol no se elige en el registro público', () => {
    const r = run('staff.create', { name: 'Lic. Nueva Profesional', email: 'nueva@demo.ar', role: 'profesional', password: 'clave1234', title: 'Nutricionista', certifications: ['antropometria'] })
    expect(db().professionals.find((p) => p.id === r.professionalId).certifications).toEqual(['antropometria'])
    setSessionUserId('u-rec')
    expectError(() => run('staff.create', { name: 'Otra Persona', email: 'x@demo.ar', role: 'direccion', password: 'clave1234', title: 'x' }), 'FORBIDDEN')
  })
})

describe('cierres y propuestas', () => {
  it('quien propone no decide; aprobar un ajuste lo vincula sin reescribir el cierre', () => {
    const closure = db().closures[0]
    const prop = db().proposals.find((p) => p.type === 'closure.adjust')
    setSessionUserId('u-rec')
    expectError(() => run('proposal.decide', { decision: 'aprobar' }, prop.id), 'FORBIDDEN')
    setSessionUserId('u-dir')
    run('proposal.decide', { decision: 'aprobar' }, prop.id)
    const after = db().closures.find((c) => c.id === closure.id)
    expect(after.total).toBe(closure.total)
    expect(after.adjustments).toHaveLength(1)
    expect(after.adjustments[0].proposalId).toBe(prop.id)
    const view = closuresView(db(), user('u-dir')).find((c) => c.id === closure.id)
    expect(view.reconciledTotal).toBe(closure.total - 2000)
    expectError(() => run('proposal.decide', { decision: 'rechazar', note: 'tarde' }, prop.id), 'ALREADY_DECIDED')
  })

  it('una propuesta creada por dirección no la puede aprobar la misma dirección', () => {
    const p = run('proposal.create', { type: 'price.change', entityId: 's-ctrl-onl', amount: 38000, validFrom: new Date(NOW + 5 * DAY).toISOString(), reason: 'Ajuste de prueba' })
    expectError(() => run('proposal.decide', { decision: 'aprobar' }, p.entityId), 'SAME_ACTOR')
  })

  it('un día solo tiene un cierre', () => {
    const day = new Date(db().closures[0].date).toISOString()
    expectError(() => run('closure.create', { date: day }), 'CLOSURE_EXISTS')
  })
})

describe('informes', () => {
  it('los ingresos coinciden con la suma de cobros no anulados y el detalle trae las mismas filas', () => {
    const from = 0
    const to = NOW + 1
    const r = incomeReport(db(), { from, to })
    const manual = db().movements.filter((m) => m.kind === 'cobro' && !m.voided)
    expect(r.total).toBe(manual.reduce((s, m) => s + m.amount, 0))
    expect(r.detail).toHaveLength(manual.length)
    expect(r.months.reduce((s, m) => s + m.receipts, 0)).toBe(manual.length)
    expect(r.voided.count).toBe(1)
    expect(r.reconciled).toBe(true)
  })

  it('sin datos aplicables los indicadores son null, no 0 %', () => {
    const far = addDays(startOfDay(NOW), 400)
    const all = reports(db(), user('u-dir'), { from: far, to: addDays(far, 7), nowMs: NOW })
    expect(all.absence.total.pct).toBeNull()
    expect(all.response.avgHours).toBeNull()
    expect(all.response.inTimePct).toBeNull()
    expect(all.income.total).toBe(0)
    expect(all.income.months).toEqual([])
  })

  it('las solicitudes vencidas aparecen en el informe de tiempo de respuesta', () => {
    const r = responseReport(db(), { from: 0, to: NOW + 1, nowMs: NOW })
    expect(r.vencidasAbiertas).toBe(3)
    expect(r.rows.filter((x) => x.status === 'Vencida').every((x) => x.overdue)).toBe(true)
  })

  it('recepción ve informes sin el de seguimiento clínico; profesionales no ven informes', () => {
    expect(reports(db(), user('u-rec'), { from: 0, to: NOW, nowMs: NOW }).followUp).toBeNull()
    expect(reports(db(), user('u-pro1'), { from: 0, to: NOW, nowMs: NOW })).toBeNull()
  })
})

describe('pruebas adversas de la pantalla /demo', () => {
  it('todas pasan y no tocan la base del usuario', () => {
    const before = JSON.stringify(getState())
    const { results } = runSelfTests()
    for (const r of results) expect(r.ok, `${r.name}: ${r.detail}`).toBe(true)
    expect(results.length).toBeGreaterThanOrEqual(10)
    expect(JSON.stringify(getState())).toBe(before)
  })
})
