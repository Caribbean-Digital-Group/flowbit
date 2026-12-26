import { MFA_ISSUER, mfaErrorMessage, normalizeTotpCode, toMfaDevices, type MfaDevice } from '~/utils/mfa'

interface MfaResult {
  success: boolean
  error: string | null
}

export interface MfaEnrollment {
  factorId: string
  /** URI `otpauth://` para el código QR. */
  uri: string
  /** Clave para escribirla a mano si no se puede escanear. */
  secret: string
}

/** Verificación en dos pasos con una app de autenticación, sobre Supabase Auth (TRY-113). */
export const useMfa = () => {
  const supabase = useSupabase()
  const authStore = useAuthStore()

  /** Dispositivos confirmados; `null` si no se pudieron leer. */
  const getDevices = async (): Promise<MfaDevice[] | null> => {
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) {
      console.error('Error listing MFA factors:', error)
      return null
    }
    return toMfaDevices(data.all)
  }

  const deleteFactor = async (factorId: string): Promise<MfaResult> => {
    const { error } = await supabase.auth.mfa.unenroll({ factorId })
    if (error) {
      console.error('Error removing MFA factor:', error)
      return { success: false, error: mfaErrorMessage(error) }
    }
    return { success: true, error: null }
  }

  /** Empieza a registrar un dispositivo. No cuenta hasta que `verifyCode` lo confirma. */
  const startEnrollment = async (name: string): Promise<{ enrollment: MfaEnrollment | null, error: string | null }> => {
    // Un registro abandonado conserva su nombre y su lugar: se quita antes de empezar otro.
    const { data: factors } = await supabase.auth.mfa.listFactors()
    for (const factor of factors?.all ?? []) {
      if (factor.factor_type === 'totp' && factor.status === 'unverified') await deleteFactor(factor.id)
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: name.trim(),
      issuer: MFA_ISSUER,
    })
    if (error) {
      console.error('Error enrolling MFA factor:', error)
      return { enrollment: null, error: mfaErrorMessage(error) }
    }
    return { enrollment: { factorId: data.id, uri: data.totp.uri, secret: data.totp.secret }, error: null }
  }

  /** Comprueba el código. Si es correcto, Supabase sube esta sesión a `aal2`. */
  const verifyCode = async (factorId: string, code: string): Promise<MfaResult> => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: normalizeTotpCode(code) })
    if (error) {
      console.error('Error verifying MFA code:', error)
      return { success: false, error: mfaErrorMessage(error) }
    }
    return { success: true, error: null }
  }

  const removeDevice = async (factorId: string): Promise<MfaResult> => {
    const result = await deleteFactor(factorId)
    if (result.success) {
      // La sesión guarda una copia de los dispositivos; sin renovarla volvería a pedir el código.
      const { error } = await supabase.auth.refreshSession()
      if (error) console.error('Error refreshing session after removing MFA factor:', error)
    }
    return result
  }

  /** Abandona el inicio de sesión a medias, solo en este navegador. */
  const cancelChallenge = async (): Promise<void> => {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) console.error('Error cancelling MFA challenge:', error)
    authStore.clearSession()
  }

  return { getDevices, startEnrollment, verifyCode, removeDevice, deleteFactor, cancelChallenge }
}
