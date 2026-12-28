import { describe, expect, it } from 'vitest'
import {
  MAX_DEFAULT_TERMS_LENGTH,
  defaultTermsFor,
  prefillTerms,
  readDefaultTerms,
  validateDefaultTerms
} from '../../app/utils/orderTerms'

describe('readDefaultTerms', () => {
  it('devuelve cadenas vacías sin ajustes', () => {
    expect(readDefaultTerms(null)).toEqual({ sale: '', purchase: '' })
    expect(readDefaultTerms({ default_sale_terms: null })).toEqual({ sale: '', purchase: '' })
  })

  it('recorta espacios sobrantes', () => {
    expect(readDefaultTerms({ default_sale_terms: '  Vigencia 15 días \n', default_purchase_terms: 'Entrega en almacén' }))
      .toEqual({ sale: 'Vigencia 15 días', purchase: 'Entrega en almacén' })
  })
})

describe('defaultTermsFor', () => {
  const defaults = { sale: 'Venta', purchase: 'Compra' }
  it('elige el texto según el tipo de orden', () => {
    expect(defaultTermsFor(defaults, 'sale')).toBe('Venta')
    expect(defaultTermsFor(defaults, 'purchase')).toBe('Compra')
  })
})

describe('prefillTerms', () => {
  it('llena un campo vacío', () => {
    expect(prefillTerms('', '', 'Venta')).toBe('Venta')
    expect(prefillTerms('   ', '', 'Venta')).toBe('Venta')
  })

  it('cambia el texto precargado al cambiar de venta a compra', () => {
    expect(prefillTerms('Venta', 'Venta', 'Compra')).toBe('Compra')
  })

  it('vacía el campo si el nuevo tipo no tiene texto y el actual era el precargado', () => {
    expect(prefillTerms('Venta', 'Venta', '')).toBe('')
  })

  it('nunca pisa lo que escribió el usuario', () => {
    expect(prefillTerms('Acordado por teléfono', '', 'Venta')).toBe('Acordado por teléfono')
    expect(prefillTerms('Venta, con anticipo del 50 %', 'Venta', 'Compra')).toBe('Venta, con anticipo del 50 %')
  })
})

describe('validateDefaultTerms', () => {
  it('acepta textos dentro del límite', () => {
    expect(validateDefaultTerms('')).toBeNull()
    expect(validateDefaultTerms('a'.repeat(MAX_DEFAULT_TERMS_LENGTH))).toBeNull()
  })

  it('rechaza textos demasiado largos', () => {
    expect(validateDefaultTerms('a'.repeat(MAX_DEFAULT_TERMS_LENGTH + 1))).toMatch(/no puede pasar/)
  })
})
