// Ejecutor de comandos: el equivalente a las funciones RPC de la base.
// Cada operación crítica recibe { id, type, entityId?, expectedRev?, data }.
// - El actor sale SIEMPRE de la sesión guardada, nunca del payload.
// - Mismo id + mismos datos => devuelve el resultado guardado (sin otro efecto).
// - Mismo id + otros datos => conflicto, sin escrituras.
// - Revisión esperada distinta de la vigente => rechazo, sin escrituras.
// - Escritura de negocio + evento + registro del comando se guardan en la misma transacción.
import { clock, iso } from '../engine/clock.js'
import { fingerprint, newId } from '../engine/hash.js'
import { getState, transact, DomainError, getSessionUserId } from './store.js'
import { handlers } from './handlers.js'

let faultHook = null
/** Solo para pruebas de fallo: se llama en cada punto ctx.fault(paso). */
export function setFaultHook(fn) { faultHook = fn }

export function currentUser(db = getState()) {
  const id = getSessionUserId()
  return id ? db.users.find((u) => u.id === id) || null : null
}

export const newCommandId = () => newId('cmd')

const NOT_RECORDED = ['IDEMPOTENCY_CONFLICT', 'CONCURRENT_WRITE', 'PERSISTENCE', 'FAULT_INJECTED', 'UNAUTHENTICATED', 'FORBIDDEN', 'UNKNOWN_COMMAND']

export function execute(cmd) {
  if (!cmd?.id) throw new DomainError('COMMAND_ID', 'Falta el identificador del comando.')
  const def = handlers[cmd.type]
  if (!def) throw new DomainError('UNKNOWN_COMMAND', 'Operación desconocida.')
  const db = getState()
  const actor = currentUser(db)
  const data = cmd.data ?? {}
  const fp = fingerprint({ type: cmd.type, entityId: cmd.entityId ?? null, expectedRev: cmd.expectedRev ?? null, data, actorId: actor?.id ?? null })

  const prior = db.commands.find((c) => c.id === cmd.id)
  if (prior) return replay(prior, fp)

  try {
    return transact((draft) => {
      const again = draft.commands.find((c) => c.id === cmd.id)
      if (again) return replay(again, fp)
      authorize(def, actor)
      const now = clock.now()
      const events = []
      const ctx = {
        actor, data, cmd, now, nowIso: iso(now),
        emit(entity, entityId, before, after, effect, reason = null) {
          events.push({ id: newId('evt'), commandId: cmd.id, type: cmd.type, entity, entityId, actorId: actor?.id ?? null, at: iso(now), before, after, effect, reason,
            revFrom: before?.rev ?? null, revTo: after?.rev ?? null })
        },
        expectRev(row, label = 'registro') {
          if (cmd.expectedRev === undefined || cmd.expectedRev === null)
            throw new DomainError('REVISION_REQUIRED', 'Falta la revisión de partida. Actualizá los datos y volvé a intentar.')
          if (row.rev !== cmd.expectedRev)
            throw new DomainError('STALE_REVISION', `Este ${label} cambió mientras lo tenías abierto (vigente: revisión ${row.rev}, la tuya: ${cmd.expectedRev}). Actualizá los datos para ver el estado actual; no se aplicó ningún cambio.`, { current: row.rev, expected: cmd.expectedRev })
        },
        fault(step) {
          if (faultHook && faultHook(step, cmd)) throw new DomainError('FAULT_INJECTED', `Error simulado en el paso «${step}». Se revirtieron todas las escrituras.`)
        },
      }
      const result = def.run(draft, ctx) || {}
      draft.events.push(...events)
      draft.commands.push({
        id: cmd.id, type: cmd.type, entity: def.entity, entityId: result.entityId ?? cmd.entityId ?? null, actorId: actor?.id ?? null, at: iso(now),
        expectedRev: cmd.expectedRev ?? null, data, fingerprint: fp, status: 'aplicado', result, error: null, eventIds: events.map((e) => e.id),
      })
      return result
    })
  } catch (e) {
    if (e instanceof DomainError && !NOT_RECORDED.includes(e.code) && !e.details?.replayed) recordRejection(cmd, def, actor, data, fp, e)
    throw e
  }
}

function replay(prior, fp) {
  if (prior.fingerprint !== fp)
    throw new DomainError('IDEMPOTENCY_CONFLICT', 'Este envío ya se registró con otros datos. Actualizá la pantalla y volvé a intentar; no se aplicó ningún cambio.')
  if (prior.status === 'aplicado') return { ...prior.result, replayed: true }
  throw new DomainError(prior.error.code, prior.error.message, { ...(prior.error.details || {}), replayed: true })
}

function authorize(def, actor) {
  if (def.roles === 'public') return
  if (!actor) throw new DomainError('UNAUTHENTICATED', 'Tu sesión terminó. Ingresá de nuevo.')
  if (!def.roles.includes(actor.role)) throw new DomainError('FORBIDDEN', 'Tu rol no tiene permiso para esta operación.')
}

/** El rechazo de negocio queda registrado (sin evento de dominio) para que un reintento con el mismo id devuelva lo mismo. */
function recordRejection(cmd, def, actor, data, fp, e) {
  try {
    transact((draft) => {
      if (draft.commands.some((c) => c.id === cmd.id)) return
      draft.commands.push({
        id: cmd.id, type: cmd.type, entity: def.entity, entityId: cmd.entityId ?? null, actorId: actor?.id ?? null, at: iso(clock.now()),
        expectedRev: cmd.expectedRev ?? null, data, fingerprint: fp, status: 'rechazado', result: null,
        error: { code: e.code, message: e.message, details: e.details || {} }, eventIds: [],
      })
    })
  } catch {
    // si tampoco se puede registrar el rechazo, el estado de negocio sigue intacto
  }
}
