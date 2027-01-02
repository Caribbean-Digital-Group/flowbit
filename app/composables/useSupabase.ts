import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'
import { emailConfirmUrl } from '~/utils/authRedirect'
import { isEmailNotConfirmedError, resendErrorMessage } from '~/utils/confirmationResend'
import { passwordErrorMessage } from '~/utils/password'

let supabaseClient: SupabaseClient<Database> | null = null

export const useSupabase = () => {
  const config = useRuntimeConfig()

  if (!supabaseClient) {
    supabaseClient = createClient<Database>(
      config.public.supabaseUrl as string,
      config.public.supabasePublishableKey as string
    )
  }

  return supabaseClient
}

// Get the current authenticated user
export const useSupabaseUser = async () => {
  const supabase = useSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error) {
    console.error('Error getting user:', error)
    return null
  }
  
  return user
}

// Get the current session
export const useSupabaseSession = async () => {
  const supabase = useSupabase()
  const { data: { session }, error } = await supabase.auth.getSession()
  
  if (error) {
    console.error('Error getting session:', error)
    return null
  }
  
  return session
}

interface LoginCredentials {
  email: string
  password: string
}

interface AuthResult {
  success: boolean
  error: string | null
  requiresConfirmation?: boolean
  /** La contraseña es correcta, pero falta confirmar el correo. */
  emailNotConfirmed?: boolean
}

interface ChangePasswordResult extends AuthResult {
  /** `false` si la contraseña cambió pero las otras sesiones siguen abiertas. */
  otherSessionsClosed: boolean
}

/**
 * Comprueba una contraseña sin tocar la sesión en uso (TRY-149).
 * Va en un cliente aparte y en memoria: iniciar sesión en el cliente de la app la reemplazaría por una
 * sin el código de la verificación en dos pasos.
 */
const checkPassword = async (credentials: LoginCredentials): Promise<string | null> => {
  const config = useRuntimeConfig()
  const client = createClient<Database>(
    config.public.supabaseUrl as string,
    config.public.supabasePublishableKey as string,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'flowbit:password-check' } }
  )
  const { error } = await client.auth.signInWithPassword(credentials)
  if (error) {
    if (error.code !== 'invalid_credentials') console.error('Error checking current password:', error)
    return passwordErrorMessage(error)
  }
  const { error: signOutError } = await client.auth.signOut({ scope: 'local' })
  if (signOutError) console.error('Error closing password check session:', signOutError)
  return null
}

export const useSupabaseAuth = () => {
  const supabase = useSupabase()
  const authStore = useAuthStore()

  const isInvalidCredentialsError = (error: { code?: string; message?: string } | null): boolean => {
    if (!error) return false
    if (error.code === 'invalid_credentials') return true
    return /invalid login credentials/i.test(error.message || '')
  }

  const isUserAlreadyRegisteredError = (error: { code?: string; message?: string } | null): boolean => {
    if (!error) return false
    if (error.code === 'user_already_exists') return true
    return /user already registered|already exists/i.test(error.message || '')
  }

  const signIn = async (credentials: LoginCredentials): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    })

    if (error) {
      console.error('Error signing in:', error)
      return { success: false, error: error.message }
    }

    if (data.session) {
      await authStore.setSession(data.session)
    }

    return { success: true, error: null }
  }

  /** `redirect`: ruta interna que se abre después de confirmar el correo. */
  const signUp = async (credentials: LoginCredentials, redirect?: unknown): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signUp({
      email: credentials.email,
      password: credentials.password,
      options: { emailRedirectTo: emailConfirmUrl(window.location.origin, redirect) },
    })

    if (error) {
      console.error('Error signing up:', error)
      return { success: false, error: error.message }
    }

    if (data.user && !data.session) {
      return { success: true, error: null, requiresConfirmation: true }
    }

    if (data.session) {
      await authStore.setSession(data.session)
    }

    return { success: true, error: null }
  }

  /** Pide otro correo de confirmación. `success` no dice si la cuenta existe: Supabase responde igual. */
  const resendConfirmation = async (email: string, redirect?: unknown): Promise<AuthResult> => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: emailConfirmUrl(window.location.origin, redirect) },
    })
    if (error) console.error('Error resending confirmation email:', error)

    const message = resendErrorMessage(error)
    return { success: !message, error: message }
  }

  const signInOrSignUp = async (credentials: LoginCredentials): Promise<AuthResult> => {
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    })

    if (!signInError) {
      if (signInData.session) {
        await authStore.setSession(signInData.session)
      }
      return { success: true, error: null }
    }

    if (isEmailNotConfirmedError(signInError)) {
      return { success: false, error: 'Aún no confirmas tu correo. Abre el enlace que te enviamos o pide otro.', emailNotConfirmed: true }
    }

    if (!isInvalidCredentialsError(signInError)) {
      console.error('Error signing in:', signInError)
      return { success: false, error: signInError.message }
    }

    return { success: false, error: 'Correo electrónico o contraseña incorrectos.' }
  }

  const signInOrCreate = async (credentials: LoginCredentials): Promise<AuthResult> => {
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    })

    if (!signInError) {
      if (signInData.session) {
        await authStore.setSession(signInData.session)
      }
      return { success: true, error: null }
    }

    if (!isInvalidCredentialsError(signInError)) {
      console.error('Error signing in:', signInError)
      return { success: false, error: signInError.message }
    }

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: credentials.email,
      password: credentials.password,
    })

    if (signUpError) {
      if (isUserAlreadyRegisteredError(signUpError)) {
        return { success: false, error: 'Correo electrónico o contraseña incorrectos.' }
      }
      console.error('Error signing up:', signUpError)
      return { success: false, error: signUpError.message }
    }

    if (signUpData.user && !signUpData.session) {
      return { success: false, error: 'Se envió un correo de confirmación. Revisa tu bandeja de entrada.' }
    }

    if (signUpData.session) {
      await authStore.setSession(signUpData.session)
    }

    return { success: true, error: null }
  }

  const signOut = async (): Promise<AuthResult> => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      console.error('Error signing out:', error)
      return { success: false, error: error.message }
    }

    authStore.clearSession()

    return { success: true, error: null }
  }

  const requestPasswordReset = async (email: string): Promise<AuthResult> => {
    const redirectTo = `${window.location.origin}/reset-password`
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })

    if (error) {
      console.error('Error requesting password reset:', error)
      return { success: false, error: error.message }
    }

    return { success: true, error: null }
  }

  const updatePassword = async (password: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      console.error('Error updating password:', error)
      return { success: false, error: passwordErrorMessage(error) }
    }

    return { success: true, error: null }
  }

  /** Cambia la contraseña de quien tiene la sesión abierta y cierra sus demás sesiones. */
  const changePassword = async (currentPassword: string, newPassword: string): Promise<ChangePasswordResult> => {
    const email = authStore.user?.email
    if (!email) return { success: false, error: passwordErrorMessage({ code: 'session_not_found' }), otherSessionsClosed: false }

    const checkError = await checkPassword({ email, password: currentPassword })
    if (checkError) return { success: false, error: checkError, otherSessionsClosed: false }

    const result = await updatePassword(newPassword)
    if (!result.success) return { ...result, otherSessionsClosed: false }

    const { error } = await supabase.auth.signOut({ scope: 'others' })
    if (error) console.error('Error signing out other sessions:', error)
    return { success: true, error: null, otherSessionsClosed: !error }
  }

  return { signIn, signUp, resendConfirmation, signInOrSignUp, signInOrCreate, signOut, requestPasswordReset, updatePassword, changePassword }
}
