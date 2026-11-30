import { describe, it, expect } from 'vitest'
import { normalizePhone, formatPhone, whatsappLink } from './phone.js'

describe('celular de 10 dígitos', () => {
  it('acepta las formas habituales y las lleva a 10 dígitos', () => {
    expect(normalizePhone('11 5555 1234')).toBe('1155551234')
    expect(normalizePhone('+54 9 11 5555-1234')).toBe('1155551234')
    expect(normalizePhone('54 11 5555 1234')).toBe('1155551234')
    expect(normalizePhone('011 5555 1234')).toBe('1155551234')
    expect(normalizePhone('351 555 1234')).toBe('3515551234')
  })
  it('rechaza números cortos o largos', () => {
    expect(normalizePhone('15 5555 123')).toBeNull()
    expect(normalizePhone('11 15 5555 1234')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })
  it('formatea y arma el enlace de WhatsApp sin enviarlo', () => {
    expect(formatPhone('1155551234')).toBe('11 5555-1234')
    expect(whatsappLink('1155551234', 'Hola')).toBe('https://wa.me/5491155551234?text=Hola')
  })
})
