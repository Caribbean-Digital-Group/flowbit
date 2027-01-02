/** Reenvío del correo de confirmación de cuenta (TRY-163). */

/** Espera entre envíos. Es la que Supabase aplica por correo de forma predeterminada. */
export const RESEND_COOLDOWN_SECONDS = 60

/** Segundos que faltan para poder pedir otro correo; 0 si ya se puede. */
export const resendSecondsLeft = (availableAt: number, now: number): number =>
  Math.max(0, Math.ceil((availableAt - now) / 1000))

/** Supabase solo responde esto con la contraseña correcta: avisarlo no revela cuentas ajenas. */
export const isEmailNotConfirmedError = (error: { code?: string; message?: string } | null): boolean =>
  error?.code === 'email_not_confirmed' || /email not confirmed/i.test(error?.message ?? '')

/**
 * Mensaje de un reenvío fallido, o `null` si la persona debe ver el aviso normal.
 * El límite de envíos por correo solo se dispara con cuentas que existen: mostrarlo las revelaría.
 */
export const resendErrorMessage = (error: { code?: string } | null): string | null => {
  if (!error || error.code === 'over_email_send_rate_limit') return null
  if (error.code === 'over_request_rate_limit') return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.'
  if (error.code === 'validation_failed' || error.code === 'email_address_invalid') return 'Revisa que el correo esté bien escrito.'
  return 'No se pudo pedir el correo. Intenta de nuevo.'
}
