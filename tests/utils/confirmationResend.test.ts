import { describe, expect, it } from 'vitest'
import { isEmailNotConfirmedError, resendErrorMessage, resendSecondsLeft } from '../../app/utils/confirmationResend'

describe('resendSecondsLeft', () => {
  it('redondea hacia arriba y nunca es negativo', () => {
    expect(resendSecondsLeft(60_000, 0)).toBe(60)
    expect(resendSecondsLeft(60_000, 59_001)).toBe(1)
    expect(resendSecondsLeft(60_000, 60_000)).toBe(0)
    expect(resendSecondsLeft(0, 5_000)).toBe(0)
  })
})

describe('isEmailNotConfirmedError', () => {
  it('reconoce el código y el mensaje de Supabase', () => {
    expect(isEmailNotConfirmedError({ code: 'email_not_confirmed' })).toBe(true)
    expect(isEmailNotConfirmedError({ message: 'Email not confirmed' })).toBe(true)
    expect(isEmailNotConfirmedError({ code: 'invalid_credentials' })).toBe(false)
    expect(isEmailNotConfirmedError(null)).toBe(false)
  })
})

describe('resendErrorMessage', () => {
  it('el límite por correo se ve igual que un envío correcto: no revela la cuenta', () => {
    expect(resendErrorMessage({ code: 'over_email_send_rate_limit' })).toBeNull()
    expect(resendErrorMessage(null)).toBeNull()
  })

  it('explica los demás errores en español', () => {
    expect(resendErrorMessage({ code: 'over_request_rate_limit' })).toContain('Espera')
    expect(resendErrorMessage({ code: 'validation_failed' })).toContain('correo')
    expect(resendErrorMessage({ code: 'unexpected_failure' })).toContain('Intenta de nuevo')
  })
})
