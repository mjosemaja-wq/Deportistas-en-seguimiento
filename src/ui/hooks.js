import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getState, subscribe, getSessionUserId } from '../db/store.js'
import { execute, newCommandId } from '../db/commands.js'
import { clock } from '../engine/clock.js'

/** Estado de la base (se actualiza al escribir, también desde otra pestaña). */
export function useDb() {
  return useSyncExternalStore(subscribe, getState, getState)
}

export function useUser() {
  const db = useDb()
  const id = useSyncExternalStore(subscribe, getSessionUserId, getSessionUserId)
  return id ? db.users.find((u) => u.id === id) || null : null
}

/** "Ahora" que se refresca solo, para que las solicitudes pasen a Vencida sin recargar. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(clock.now())
  useEffect(() => {
    const t = setInterval(() => setNow(clock.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/**
 * Ejecuta comandos desde un formulario.
 * - Reusa el mismo id mientras los datos no cambien: un doble clic no duplica nada.
 * - Ante un rechazo conserva lo escrito y devuelve errores por campo.
 */
export function useCommand() {
  const [state, setState] = useState({ pending: false, error: null, result: null })
  const ref = useRef({ id: null, key: null })

  const run = useCallback((cmd) => {
    const key = JSON.stringify({ t: cmd.type, e: cmd.entityId, r: cmd.expectedRev, d: cmd.data })
    if (ref.current.key !== key) ref.current = { id: newCommandId(), key }
    setState({ pending: true, error: null, result: null })
    try {
      const result = execute({ ...cmd, id: ref.current.id })
      setState({ pending: false, error: null, result })
      return result
    } catch (e) {
      const error = { code: e.code || 'ERROR', message: e.message || 'No pudimos completar la acción. Probá de nuevo.', fields: e.details?.fields || {}, fails: e.details?.fails || [] }
      setState({ pending: false, error, result: null })
      // Un rechazo de negocio con este id queda registrado: para reintentar con datos
      // actualizados hace falta un id nuevo.
      ref.current = { id: null, key: null }
      return null
    }
  }, [])

  const reset = useCallback(() => {
    ref.current = { id: null, key: null }
    setState({ pending: false, error: null, result: null })
  }, [])

  return { ...state, run, reset }
}

export function useCopy() {
  const [copied, setCopied] = useState(false)
  const copy = useCallback(async (text) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [])
  return { copied, copy }
}
