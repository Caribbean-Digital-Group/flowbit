import { isRateLimited } from '../../utils/analyticsIngest'
import { callUserRpc, readNotificationEnv } from '../../utils/notificationDispatch'
import { encryptSecret } from '../../utils/secretBox'
import { checkRequestSession, extractBearerToken } from '../../utils/supabaseSession'

/**
 * `POST /api/notifications/smtp-password` — guarda la contraseña del SMTP propio (TRY-35).
 *
 * Body: `{ companyId, password }`. `password` vacío o `null` la borra.
 * El servidor la cifra con `NOTIFICATIONS_ENCRYPTION_KEY` y la guarda con el
 * RPC `save_notification_smtp_password` usando el JWT de la persona, así que
 * es la base la que valida que sea owner/admin de la empresa. La contraseña en
 * claro nunca se guarda ni se devuelve.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_PASSWORD_LENGTH = 512

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store, max-age=0')

  const ip = getHeader(event, 'x-nf-client-connection-ip')
    || getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown'
  if (isRateLimited(`notifications-smtp-password:${ip}`)) {
    setResponseStatus(event, 429)
    return { status: 'rate_limited' }
  }

  const session = await checkRequestSession(event)
  if (session !== 'valid') {
    setResponseStatus(event, session === 'unavailable' ? 503 : 401)
    return { status: session === 'unavailable' ? 'unavailable' : 'unauthorized' }
  }
  const token = extractBearerToken(getHeader(event, 'authorization'))!

  const body = await readBody<{ companyId?: unknown; password?: unknown } | null>(event).catch(() => null)
  const companyId = typeof body?.companyId === 'string' && UUID_PATTERN.test(body.companyId) ? body.companyId : null
  const password = typeof body?.password === 'string' ? body.password : null
  if (!companyId || (password !== null && password.length > MAX_PASSWORD_LENGTH)) {
    setResponseStatus(event, 400)
    return { status: 'invalid_request' }
  }

  let ciphertext: string | null = null
  if (password) {
    const env = readNotificationEnv(event)
    if (!env.encryptionKey) {
      setResponseStatus(event, 503)
      return {
        status: 'encryption_unavailable',
        message: 'Falta NOTIFICATIONS_ENCRYPTION_KEY en el servidor: no se pueden guardar contraseñas SMTP.'
      }
    }
    ciphertext = encryptSecret(password, env.encryptionKey)
  }

  const result = await callUserRpc<boolean>(event, token, 'save_notification_smtp_password', {
    p_company_id: companyId,
    p_ciphertext: ciphertext
  })
  if (result.error) {
    setResponseStatus(event, result.status === 403 || result.status === 401 ? 403 : 400)
    return { status: 'error', message: result.error }
  }

  return { status: 'ok', password_set: result.data === true }
})
