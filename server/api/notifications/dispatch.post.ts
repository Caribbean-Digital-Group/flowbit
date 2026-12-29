import { isRateLimited } from '../../utils/analyticsIngest'
import { dispatchNotifications, readNotificationEnv } from '../../utils/notificationDispatch'
import { checkRequestSession } from '../../utils/supabaseSession'

/**
 * `POST /api/notifications/dispatch` — envía los avisos por correo en cola (TRY-35).
 *
 * Quién lo llama:
 *  - La función programada de Netlify (`netlify/functions/notifications-dispatch.mts`)
 *    cada 5 minutos, con `Authorization: Bearer <NOTIFICATIONS_DISPATCH_TOKEN>`.
 *  - El panel, con la sesión de la persona, para enviar al momento un correo de
 *    prueba, un reenvío desde el registro (TRY-106), una cotización para el
 *    cliente (TRY-127) o una invitación al equipo (TRY-141), con `{ id }`.
 *
 * Solo envía lo que ya está en la cola: llamarlo no crea correos. Aun así se
 * exige el token o una sesión válida, y se estrangula por IP.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const secureEquals = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store, max-age=0')

  const ip = getHeader(event, 'x-nf-client-connection-ip')
    || getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown'
  if (isRateLimited(`notifications-dispatch:${ip}`)) {
    setResponseStatus(event, 429)
    return { status: 'rate_limited' }
  }

  const env = readNotificationEnv(event)
  const provided = getHeader(event, 'authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
  const isCron = Boolean(env.dispatchToken) && secureEquals(env.dispatchToken, provided)

  if (!isCron) {
    const session = await checkRequestSession(event)
    if (session === 'unavailable') {
      setResponseStatus(event, 503)
      return { status: 'unavailable' }
    }
    if (session !== 'valid') {
      setResponseStatus(event, 401)
      return { status: 'unauthorized' }
    }
  }

  const body = await readBody<{ id?: unknown } | null>(event).catch(() => null)
  const onlyId = typeof body?.id === 'string' && UUID_PATTERN.test(body.id) ? body.id : null

  // Desde el panel solo se despacha un aviso concreto (prueba, reenvío, cotización o invitación); el lote completo es del cron.
  if (!isCron && !onlyId) {
    setResponseStatus(event, 400)
    return { status: 'missing_id' }
  }

  const results = await dispatchNotifications(event, { limit: onlyId ? 1 : 25, onlyId })
  if (results === null) {
    setResponseStatus(event, 503)
    return {
      status: 'unavailable',
      reason: 'No se pudo leer la cola: revisa SUPABASE_SECRET_KEY y que la migración de notificaciones esté aplicada.'
    }
  }

  return { status: 'ok', processed: results.length, results }
})
