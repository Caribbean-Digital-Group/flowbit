/**
 * Reglas de contraseña compartidas por el registro, la recuperación, el perfil y la cuenta de la tienda (TRY-149).
 * Solo se aplican al crear o cambiar una contraseña: quien ya tiene una más corta puede seguir entrando.
 */
export const PASSWORD_MIN_LENGTH = 8

/** Motivo por el que la contraseña nueva no sirve, o `null` si es válida. */
export const newPasswordError = (password: string, confirmation: string): string | null => {
  if (password.length < PASSWORD_MIN_LENGTH) return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`
  if (password !== confirmation) return 'Las contraseñas no coinciden.'
  return null
}

const PASSWORD_ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: 'La contraseña actual no es correcta.',
  same_password: 'La contraseña nueva debe ser distinta de la actual.',
  weak_password: 'Esa contraseña es fácil de adivinar. Usa una más larga o combina letras, números y símbolos.',
  insufficient_aal: 'Cierra sesión y vuelve a entrar con tu código para hacer este cambio.',
  reauthentication_needed: 'Por seguridad, cierra sesión, vuelve a entrar e intenta de nuevo.',
  session_not_found: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
}

/** Mensaje en español para un error de Supabase Auth al comprobar o cambiar la contraseña. */
export const passwordErrorMessage = (error: { code?: string } | null): string =>
  PASSWORD_ERROR_MESSAGES[error?.code ?? ''] ?? 'No se pudo cambiar la contraseña. Intenta de nuevo.'
