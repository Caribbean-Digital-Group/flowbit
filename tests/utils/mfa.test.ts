import { describe, expect, it } from 'vitest'
import { formatTotpSecret, isCompleteTotpCode, isMfaPending, mfaErrorMessage, normalizeTotpCode, toMfaDevices } from '../../app/utils/mfa'

describe('isMfaPending', () => {
  it('pide el código solo si hay un dispositivo confirmado y la sesión no lo pasó', () => {
    expect(isMfaPending({ currentLevel: 'aal1', nextLevel: 'aal2' })).toBe(true)
    expect(isMfaPending({ currentLevel: null, nextLevel: 'aal2' })).toBe(true)
    expect(isMfaPending({ currentLevel: 'aal2', nextLevel: 'aal2' })).toBe(false)
  })
  it('no cambia nada para quien no la activó o no tiene sesión', () => {
    expect(isMfaPending({ currentLevel: 'aal1', nextLevel: 'aal1' })).toBe(false)
    expect(isMfaPending({ currentLevel: null, nextLevel: null })).toBe(false)
    expect(isMfaPending(null)).toBe(false)
  })
})

describe('código TOTP', () => {
  it('acepta el código como lo muestran las apps', () => {
    expect(normalizeTotpCode(' 123 456 ')).toBe('123456')
    expect(normalizeTotpCode('123-4567')).toBe('123456')
    expect(isCompleteTotpCode('012 345')).toBe(true)
    expect(isCompleteTotpCode('12345')).toBe(false)
    expect(isCompleteTotpCode('')).toBe(false)
  })
  it('agrupa la clave manual de cuatro en cuatro', () => {
    expect(formatTotpSecret('ABCDEFGHIJ')).toBe('ABCD EFGH IJ')
    expect(formatTotpSecret('ABCDEFGH')).toBe('ABCD EFGH')
  })
})

describe('toMfaDevices', () => {
  const factor = { id: 'a', friendly_name: 'Teléfono', factor_type: 'totp', status: 'verified', created_at: '2026-12-02T00:00:00Z' }
  it('deja solo apps confirmadas, en orden de alta', () => {
    expect(toMfaDevices([
      factor,
      { ...factor, id: 'b', friendly_name: ' ', created_at: '2026-12-01T00:00:00Z' },
      { ...factor, id: 'c', status: 'unverified' },
      { ...factor, id: 'd', factor_type: 'phone' },
    ])).toEqual([
      { id: 'b', name: 'App de autenticación', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'a', name: 'Teléfono', createdAt: '2026-12-02T00:00:00Z' },
    ])
  })
})

describe('mfaErrorMessage', () => {
  it('traduce los errores conocidos y no muestra los demás en crudo', () => {
    expect(mfaErrorMessage({ code: 'mfa_verification_failed' })).toContain('no es correcto')
    expect(mfaErrorMessage({ code: 'unexpected' })).toBe('No se pudo completar la verificación. Intenta de nuevo.')
    expect(mfaErrorMessage(null)).toBe('No se pudo completar la verificación. Intenta de nuevo.')
  })
})
