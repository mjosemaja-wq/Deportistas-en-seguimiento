// Huella de datos de un comando: JSON con claves ordenadas + FNV-1a de 32 bits.
// Sirve para detectar "mismo id, otros datos". No es criptográfica.

export function stableStringify(value) {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

export function fnv1a(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export const fingerprint = (value) => fnv1a(stableStringify(value))

let counter = 0
/** Id único local (no depende de crypto para funcionar en cualquier navegador). */
export function newId(prefix = 'id') {
  counter = (counter + 1) % 1e6
  const rnd = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? Array.from(crypto.getRandomValues(new Uint32Array(2))).map((n) => n.toString(36)).join('')
    : Math.random().toString(36).slice(2)
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${rnd}`.slice(0, 40)
}
