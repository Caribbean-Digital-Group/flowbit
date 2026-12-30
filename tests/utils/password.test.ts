import { describe, expect, it } from 'vitest'
import { newPasswordError, passwordErrorMessage } from '../../app/utils/password'

describe('newPasswordError', () => {
  it('pide al menos 8 caracteres', () => {
    expect(newPasswordError('1234567', '1234567')).toContain('al menos 8 caracteres')
    expect(newPasswordError('12345678', '12345678')).toBeNull()
  })
  it('exige que la confirmación sea idéntica', () => {
    expect(newPasswordError('una-clave-larga', 'una-clave-Larga')).toBe('Las contraseñas no coinciden.')
    expect(newPasswordError('una-clave-larga', '')).toBe('Las contraseñas no coinciden.')
  })
})

describe('passwordErrorMessage', () => {
  it('traduce los errores conocidos y no muestra el texto en inglés de los demás', () => {
    expect(passwordErrorMessage({ code: 'invalid_credentials' })).toBe('La contraseña actual no es correcta.')
    expect(passwordErrorMessage({ code: 'same_password' })).toContain('distinta de la actual')
    expect(passwordErrorMessage({ code: 'otro' })).toBe('No se pudo cambiar la contraseña. Intenta de nuevo.')
    expect(passwordErrorMessage(null)).toBe('No se pudo cambiar la contraseña. Intenta de nuevo.')
  })
})
