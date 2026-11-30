// Importes en pesos argentinos enteros. Nunca se usan decimales para dinero.
const fmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })

export const formatARS = (n) => fmt.format(n)

/** Porcentaje de un importe, redondeado al peso más cercano (0,5 hacia arriba). */
export function percentOf(amount, pct) {
  if (!Number.isInteger(amount)) throw new Error('El importe debe ser un entero en pesos')
  return Math.round((amount * pct) / 100)
}
