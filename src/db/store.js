// "Base de datos" de la demo sobre localStorage.
// Toda escritura pasa por transact(): se trabaja sobre una copia, y solo si la función
// termina sin errores se guarda el estado completo de una vez. Si algo falla a mitad de
// camino no queda ninguna escritura parcial (rollback). La revisión global (meta.dbRev)
// impide guardar encima de un estado que otra pestaña cambió mientras tanto.
import { clock } from '../engine/clock.js'
import { buildSeed } from './seed.js'
import { applySettings } from '../engine/catalog.js'

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {}
export const STORAGE_KEY = env.VITE_STORAGE_KEY || 'pulso-seguimiento:v5'
const SESSION_KEY = `${STORAGE_KEY}:session`

export class DomainError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'DomainError'
    this.code = code
    this.details = details
  }
}

export class PersistenceError extends DomainError {
  constructor(message) {
    super('PERSISTENCE', message)
    this.name = 'PersistenceError'
  }
}

/* Almacenamiento: localStorage en el navegador, memoria en pruebas. */
function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) },
  }
}

let storage = typeof localStorage !== 'undefined' ? localStorage : memoryStorage()
let cache = null
let cacheRaw = null
const listeners = new Set()

/** Solo para pruebas: reemplaza el almacenamiento. */
export function useStorage(s) {
  storage = s
  cache = null
  cacheRaw = null
}
export const createMemoryStorage = memoryStorage

function readRaw() {
  return storage.getItem(STORAGE_KEY)
}

function writeRaw(state) {
  const raw = JSON.stringify(state)
  try {
    storage.setItem(STORAGE_KEY, raw)
  } catch {
    throw new PersistenceError('No pudimos guardar los cambios en este navegador (almacenamiento lleno o bloqueado). No se aplicó nada: liberá espacio y volvé a intentar.')
  }
  cache = state
  cacheRaw = raw
  applySettings(state.settings)
}

export const getStorage = () => storage

/** Estado actual (solo lectura). Crea la semilla la primera vez. */
export function getState() {
  const raw = readRaw()
  if (raw && raw === cacheRaw && cache) return cache
  if (!raw) {
    const seeded = buildSeed(clock.now())
    writeRaw(seeded)
    return seeded
  }
  try {
    cache = JSON.parse(raw)
    cacheRaw = raw
    applySettings(cache.settings)
  } catch {
    const seeded = buildSeed(clock.now())
    writeRaw(seeded)
  }
  return cache
}

/**
 * Ejecuta fn(borrador) de forma atómica. Si fn lanza una excepción, no se guarda nada.
 * Devuelve lo que devuelva fn.
 */
export function transact(fn) {
  const base = getState()
  const baseRev = base.meta.dbRev
  const draft = structuredClone(base)
  const result = fn(draft) // cualquier throw acá descarta el borrador completo
  // Control optimista: si el estado guardado cambió desde que empezamos, se rechaza.
  const now = readRaw()
  if (now !== cacheRaw) {
    const latest = now ? JSON.parse(now) : null
    if (!latest || latest.meta.dbRev !== baseRev)
      throw new DomainError('CONCURRENT_WRITE', 'Otra sesión guardó cambios recién. Actualizá los datos y volvé a intentar.')
  }
  draft.meta.dbRev = baseRev + 1
  draft.meta.updatedAt = new Date(clock.now()).toISOString()
  writeRaw(draft)
  notify()
  return result
}

export function resetDatabase() {
  storage.removeItem(STORAGE_KEY)
  cache = null
  cacheRaw = null
  getState()
  notify()
}

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify() {
  for (const fn of listeners) fn()
}

// Otra pestaña cambió la base: invalidar la caché y avisar.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === SESSION_KEY) {
      cache = null
      cacheRaw = null
      notify()
    }
  })
}

/* ───────────── Sesión ───────────── */

export function getSessionUserId() {
  return storage.getItem(SESSION_KEY)
}
export function setSessionUserId(id) {
  if (id) storage.setItem(SESSION_KEY, id)
  else storage.removeItem(SESSION_KEY)
  notify()
}
