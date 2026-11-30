// Pruebas adversas ejecutables desde la pantalla /demo. Corren sobre una base aislada en memoria
// (no tocan los datos del navegador) con el reloj fijo, y devuelven lo que se observó en cada caso.
import { clock, addDays, startOfDay } from '../engine/clock.js'
import { useStorage, getStorage, createMemoryStorage, getState, setSessionUserId } from './store.js'
import { execute, setFaultHook } from './commands.js'
import { freeSlots, chartView, portalClinical, listPatients } from './queries.js'
import { incomeReport } from './reports.js'
import { balanceOf } from '../engine/rules.js'

const FIXED = new Date(2026, 11, 7, 10, 0).getTime()

function expectCode(fn, code) {
  try { fn() } catch (e) { if (e.code === code) return e.message; throw new Error(`Se esperaba ${code} y llegó ${e.code}: ${e.message}`) }
  throw new Error(`Se esperaba el rechazo ${code} y la operación se aplicó`)
}
const slot = () => {
  for (let d = 1; d < 10; d++) {
    const s = freeSlots(getState(), { serviceId: 's-ctrl', professionalId: 'pro-1', dayMs: addDays(startOfDay(FIXED), d), nowMs: FIXED })
    if (s.length) return new Date(s[0]).toISOString()
  }
  throw new Error('sin horario libre')
}

const CASES = [
  ['Mismo id y mismos datos: un solo efecto y el mismo resultado', () => {
    setSessionUserId('u-rec')
    const cmd = { id: 'st-1', type: 'appointment.book', data: { patientId: 'pac-05', serviceId: 's-ctrl', professionalId: 'pro-1', start: slot() } }
    const before = getState().appointments.length
    const a = execute(cmd)
    const b = execute(cmd)
    if (!b.replayed || a.entityId !== b.entityId || getState().appointments.length !== before + 1) throw new Error('Se duplicó el turno')
    return `Turno ${a.entityId} reservado una sola vez; el reintento devolvió el mismo resultado.`
  }],
  ['Mismo id con otros datos: conflicto sin escrituras', () => {
    setSessionUserId('u-rec')
    const start = slot()
    execute({ id: 'st-2', type: 'appointment.book', data: { patientId: 'pac-05', serviceId: 's-ctrl', professionalId: 'pro-1', start } })
    const snap = JSON.stringify(getState())
    const msg = expectCode(() => execute({ id: 'st-2', type: 'appointment.book', data: { patientId: 'pac-11', serviceId: 's-ctrl', professionalId: 'pro-1', start } }), 'IDEMPOTENCY_CONFLICT')
    if (JSON.stringify(getState()) !== snap) throw new Error('Hubo escrituras')
    return msg
  }],
  ['Revisión desactualizada: rechazo y estado confirmado intacto', () => {
    setSessionUserId('u-rec')
    const req = getState().requests.find((r) => r.status === 'Nueva')
    execute({ id: 'st-3a', type: 'request.contact', entityId: req.id, expectedRev: req.rev })
    const snap = JSON.stringify(getState().requests.find((r) => r.id === req.id))
    const msg = expectCode(() => execute({ id: 'st-3b', type: 'request.discard', entityId: req.id, expectedRev: req.rev, data: { reason: 'duplicada' } }), 'STALE_REVISION')
    if (JSON.stringify(getState().requests.find((r) => r.id === req.id)) !== snap) throw new Error('Se modificó el estado confirmado')
    return msg
  }],
  ['Dos sesiones por el último bloque: una reserva, la otra recibe conflicto', () => {
    const start = slot()
    setSessionUserId('u-rec')
    execute({ id: 'st-4a', type: 'appointment.book', data: { patientId: 'pac-05', serviceId: 's-ctrl', professionalId: 'pro-1', start } })
    setSessionUserId('u-dir')
    const msg = expectCode(() => execute({ id: 'st-4b', type: 'appointment.book', data: { patientId: 'pac-11', serviceId: 's-ctrl', professionalId: 'pro-1', start } }), 'PRO_BUSY')
    const taken = getState().appointments.filter((a) => a.start === start && a.professionalId === 'pro-1' && a.status === 'Reservado').length
    if (taken !== 1) throw new Error(`Hay ${taken} reservas en el mismo bloque`)
    return `Una sola reserva en el bloque. Segunda sesión: «${msg}»`
  }],
  ['Error a mitad del procedimiento: rollback de todas las escrituras', () => {
    setSessionUserId('u-rec')
    const req = getState().requests.find((r) => r.status === 'Nueva')
    const snap = JSON.stringify(getState())
    setFaultHook((step) => step === 'after-appointment')
    try {
      expectCode(() => execute({ id: 'st-5', type: 'request.convert', entityId: req.id, expectedRev: req.rev, data: { patient: { name: req.name, phone: req.phone, sport: req.sport, objective: 'Prueba', professionalId: 'pro-1' }, appointment: { serviceId: 's-prim-dep', start: slot() } } }), 'FAULT_INJECTED')
    } finally { setFaultHook(null) }
    if (JSON.stringify(getState()) !== snap) throw new Error('Quedaron escrituras parciales')
    return 'Se simuló un error después de crear paciente y turno: no quedó paciente, turno, cambio de estado ni evento.'
  }],
  ['RLS: un profesional no abre la ficha de un paciente de otro', () => {
    setSessionUserId('u-pro2')
    const msg = expectCode(() => execute({ id: 'st-6', type: 'chart.open', entityId: 'pac-01' }), 'FORBIDDEN')
    const u = getState().users.find((x) => x.id === 'u-pro2')
    if (chartView(getState(), u, 'pac-01', FIXED)) throw new Error('La consulta devolvió la ficha')
    return msg
  }],
  ['RLS: un paciente no ve datos ni notas de otro aunque cambie el id', () => {
    const sofia = getState().users.find((x) => x.id === 'u-pac2')
    const ids = listPatients(getState(), sofia, FIXED).map((p) => p.id)
    if (ids.join() !== 'pac-02') throw new Error(`Ve pacientes: ${ids.join()}`)
    if (chartView(getState(), sofia, 'pac-01', FIXED)) throw new Error('Abrió la ficha de otro')
    const portal = JSON.stringify(portalClinical(getState(), sofia))
    if (getState().notes.some((n) => portal.includes(n.text))) throw new Error('Se filtró una nota interna')
    setSessionUserId('u-pac2')
    expectCode(() => execute({ id: 'st-7', type: 'measurement.add', data: { patientId: 'pac-01', protocol: 'basica', values: { weightKg: 70, heightCm: 170 } } }), 'FORBIDDEN')
    return 'Solo ve su propio registro; la ficha ajena devuelve vacío y la escritura directa se rechaza.'
  }],
  ['Conciliación de ingresos: suma de cobros no anulados = total del informe', () => {
    const db = getState()
    const r = incomeReport(db, { from: 0, to: FIXED + 1 })
    const manual = db.movements.filter((m) => m.kind === 'cobro' && !m.voided && new Date(m.at).getTime() < FIXED + 1).reduce((s, m) => s + m.amount, 0)
    if (!r.reconciled || r.total !== manual || r.detail.length !== r.months.reduce((s, m) => s + m.receipts, 0)) throw new Error('No concilia')
    return `Total ${manual.toLocaleString('es-AR')} pesos en ${r.detail.length} recibos válidos; ${r.voided.count} anulado(s) visibles y fuera de la suma.`
  }],
  ['Cierre y corrección repetidos con el mismo id: un cierre y un ajuste vinculado', () => {
    setSessionUserId('u-rec')
    const day = new Date(startOfDay(FIXED) - 86400000).toISOString()
    const c1 = execute({ id: 'st-9a', type: 'closure.create', data: { date: day } })
    execute({ id: 'st-9a', type: 'closure.create', data: { date: day } })
    const p = execute({ id: 'st-9b', type: 'proposal.create', data: { type: 'closure.adjust', entityId: c1.entityId, amount: -1000, concept: 'Faltante', reason: 'Arqueo con diferencia' } })
    setSessionUserId('u-dir')
    execute({ id: 'st-9c', type: 'proposal.decide', entityId: p.entityId, data: { decision: 'aprobar' } })
    execute({ id: 'st-9c', type: 'proposal.decide', entityId: p.entityId, data: { decision: 'aprobar' } })
    const db = getState()
    const closures = db.closures.filter((c) => c.date === new Date(startOfDay(new Date(day).getTime())).toISOString())
    if (closures.length !== 1 || closures[0].adjustments.length !== 1 || closures[0].total !== c1.total) throw new Error('Se duplicó el cierre o el ajuste')
    return `Un cierre (${c1.total.toLocaleString('es-AR')} pesos) y un ajuste vinculado de −1.000; el total original no se reescribió.`
  }],
  ['Seña exigida tras dos ausencias (caso de aceptación)', () => {
    setSessionUserId('u-rec')
    const next = getState().appointments.find((a) => a.patientId === 'pac-01' && a.status === 'Reservado')
    const msg = expectCode(() => execute({ id: 'st-10', type: 'appointment.confirm', entityId: next.id, expectedRev: next.rev }), 'DEPOSIT_REQUIRED')
    const bal = balanceOf(getState().movements, 'pac-01').balance
    return `${msg} Saldo por las dos ausencias: ${bal.toLocaleString('es-AR')} pesos.`
  }],
]

export function runSelfTests() {
  const original = getStorage()
  const results = []
  try {
    for (const [name, fn] of CASES) {
      useStorage(createMemoryStorage())
      clock.set(FIXED)
      setFaultHook(null)
      try {
        results.push({ name, ok: true, detail: fn() })
      } catch (e) {
        results.push({ name, ok: false, detail: e.message })
      }
    }
  } finally {
    setFaultHook(null)
    clock.reset()
    useStorage(original)
  }
  return { at: new Date().toISOString(), results }
}
