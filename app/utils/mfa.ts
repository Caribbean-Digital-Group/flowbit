/**
 * Verificación en dos pasos (TOTP) — reglas puras (TRY-113).
 * La sesión de Supabase tiene un nivel: `aal1` (solo contraseña) o `aal2` (contraseña y código).
 * La base exige `aal2` a quien tiene un dispositivo confirmado; aquí solo se decide qué pantalla mostrar.
 * Ver docs/security-mfa.md.
 */
export const TOTP_CODE_LENGTH = 6
/** Nombre que ve la persona en su app de autenticación. */
export const MFA_ISSUER = 'Flowbit'

export interface MfaLevels {
  currentLevel: string | null
  nextLevel: string | null
}

export interface MfaDevice {
  id: string
  name: string
  createdAt: string
}

interface MfaFactorSource {
  id: string
  friendly_name?: string
  factor_type: string
  status: string
  created_at: string
}

/** Hay un dispositivo confirmado y esta sesión todavía no pasó el código. */
export const isMfaPending = (levels: MfaLevels | null): boolean =>
  levels?.nextLevel === 'aal2' && levels.currentLevel !== 'aal2'

/** Deja solo dígitos: las apps muestran «123 456» y así se suele pegar. */
export const normalizeTotpCode = (value: string | number): string =>
  String(value).replace(/\D/g, '').slice(0, TOTP_CODE_LENGTH)

export const isCompleteTotpCode = (value: string): boolean => normalizeTotpCode(value).length === TOTP_CODE_LENGTH

/** Clave manual en grupos de cuatro, más fácil de copiar a mano. */
export const formatTotpSecret = (secret: string): string => secret.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')

/** Apps de autenticación confirmadas, de la más antigua a la más nueva. */
export const toMfaDevices = (factors: MfaFactorSource[]): MfaDevice[] =>
  factors
    .filter(factor => factor.factor_type === 'totp' && factor.status === 'verified')
    .map(factor => ({
      id: factor.id,
      name: factor.friendly_name?.trim() || 'App de autenticación',
      createdAt: factor.created_at,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

const MFA_ERROR_MESSAGES: Record<string, string> = {
  mfa_verification_failed: 'El código no es correcto. Escribe el que muestra tu app en este momento.',
  mfa_verification_rejected: 'El código no es correcto. Escribe el que muestra tu app en este momento.',
  mfa_challenge_expired: 'El código venció. Escribe el nuevo que muestra tu app.',
  mfa_factor_name_conflict: 'Ya tienes un dispositivo con ese nombre. Elige otro.',
  mfa_factor_not_found: 'Ese dispositivo ya no está registrado. Actualiza la página.',
  too_many_enrolled_mfa_factors: 'Llegaste al máximo de dispositivos. Quita uno para agregar otro.',
  mfa_totp_enroll_not_enabled: 'La verificación en dos pasos no está habilitada en este servidor de Flowbit.',
  mfa_totp_verify_not_enabled: 'La verificación en dos pasos no está habilitada en este servidor de Flowbit.',
  insufficient_aal: 'Cierra sesión y vuelve a entrar con tu código para hacer este cambio.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
}

export const mfaErrorMessage = (error: { code?: string } | null): string =>
  MFA_ERROR_MESSAGES[error?.code ?? ''] ?? 'No se pudo completar la verificación. Intenta de nuevo.'
