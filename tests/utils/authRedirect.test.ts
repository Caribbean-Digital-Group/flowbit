import { describe, expect, it } from 'vitest'
import { emailConfirmUrl, hasAuthLinkError, sanitizeRedirect } from '../../app/utils/authRedirect'

describe('sanitizeRedirect', () => {
  it('conserva rutas internas del panel', () => {
    expect(sanitizeRedirect('/admin')).toBe('/admin')
    expect(sanitizeRedirect('/admin/orders?delivery=pending')).toBe('/admin/orders?delivery=pending')
  })
  it('conserva la vista de juego Valle Bit', () => {
    expect(sanitizeRedirect('/valle-bit')).toBe('/valle-bit')
    expect(sanitizeRedirect('/valle-bit?x=1')).toBe('/valle-bit?x=1')
    expect(sanitizeRedirect('/valle-bitx')).toBe('/admin')
    expect(sanitizeRedirect('/valle-bit\\evil')).toBe('/admin')
  })
  it('rechaza destinos externos o ajenos al panel', () => {
    expect(sanitizeRedirect('//evil.com')).toBe('/admin')
    expect(sanitizeRedirect('https://evil.com')).toBe('/admin')
    expect(sanitizeRedirect('/admin\\evil')).toBe('/admin')
    expect(sanitizeRedirect('/adminx')).toBe('/admin')
    expect(sanitizeRedirect('/manual')).toBe('/admin')
    expect(sanitizeRedirect(undefined)).toBe('/admin')
    expect(sanitizeRedirect(['/admin'])).toBe('/admin')
  })
})

describe('emailConfirmUrl', () => {
  it('lleva el destino completo, con su propia query', () => {
    const url = new URL(emailConfirmUrl('https://flowbit.test', '/admin/orders?delivery=pending&x=1'))
    expect(url.pathname).toBe('/confirm')
    expect(url.searchParams.get('redirect')).toBe('/admin/orders?delivery=pending&x=1')
  })

  it('no deja salir a otro sitio', () => {
    expect(emailConfirmUrl('https://flowbit.test', 'https://evil.com')).toBe('https://flowbit.test/confirm?redirect=%2Fadmin')
    expect(emailConfirmUrl('https://flowbit.test', undefined)).toBe('https://flowbit.test/confirm?redirect=%2Fadmin')
  })
})

describe('hasAuthLinkError', () => {
  it('reconoce el error en el hash o en la query', () => {
    expect(hasAuthLinkError('#error=access_denied&error_code=otp_expired')).toBe(true)
    expect(hasAuthLinkError('', '?redirect=%2Fadmin&error=access_denied')).toBe(true)
    expect(hasAuthLinkError('#access_token=abc&type=signup', '?redirect=%2Fadmin')).toBe(false)
    expect(hasAuthLinkError('')).toBe(false)
  })
})
