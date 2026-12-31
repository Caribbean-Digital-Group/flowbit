/**
 * Ruta de destino segura tras iniciar sesión.
 * Solo se aceptan rutas internas con sesión (`/admin...`, `/valle-bit...`) para evitar
 * redirecciones abiertas (`//evil.com`, `https://...`, `/\evil`).
 */
export const DEFAULT_AUTH_REDIRECT = '/admin'

const ALLOWED_ROOTS = ['/admin', '/valle-bit']

export const sanitizeRedirect = (value: unknown): string => {
  if (typeof value !== 'string') return DEFAULT_AUTH_REDIRECT
  const root = ALLOWED_ROOTS.find(allowed => value.startsWith(allowed))
  if (!root) return DEFAULT_AUTH_REDIRECT
  if (value.startsWith('//') || value.includes('\\')) return DEFAULT_AUTH_REDIRECT
  const rest = value.slice(root.length)
  if (rest !== '' && !/^[/?#]/.test(rest)) return DEFAULT_AUTH_REDIRECT
  return value
}

/** Página a la que vuelve quien confirma su correo (TRY-155). */
export const EMAIL_CONFIRM_PATH = '/confirm'

/**
 * Enlace al que Supabase manda después de confirmar el correo. El destino va en el enlace, no en el
 * navegador: así no se pierde si la confirmación se abre en otra pestaña o dispositivo.
 */
export const emailConfirmUrl = (origin: string, redirect: unknown): string =>
  `${origin}${EMAIL_CONFIRM_PATH}?redirect=${encodeURIComponent(sanitizeRedirect(redirect))}`

/** Supabase informa un enlace vencido o ya usado con `error` en el hash o en la query. */
export const hasAuthLinkError = (hash: string, search = ''): boolean =>
  [hash.replace(/^#/, ''), search.replace(/^\?/, '')].some((part) => {
    const params = new URLSearchParams(part)
    return params.has('error') || params.has('error_code')
  })
