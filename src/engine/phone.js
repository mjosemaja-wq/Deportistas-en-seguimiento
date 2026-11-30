// Celulares argentinos: se guardan y validan como 10 dígitos (código de área + número, sin 0 ni 15).
// Acepta que la persona escriba +54 9, 54, 0 al principio, espacios o guiones.

export function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '')
  if (d.length === 13 && d.startsWith('549')) d = d.slice(3)
  else if (d.length === 12 && d.startsWith('54')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d.length === 10 ? d : null
}

/** "11 5555-1234" para mostrar. */
export function formatPhone(input) {
  const d = normalizePhone(input)
  if (!d) return String(input || '')
  return `${d.slice(0, 2)} ${d.slice(2, 6)}-${d.slice(6)}`
}

/** Enlace de WhatsApp: lo abre la persona, el sistema no envía nada. */
export function whatsappLink(phone, text) {
  const d = normalizePhone(phone)
  return d ? `https://wa.me/549${d}?text=${encodeURIComponent(text)}` : null
}
