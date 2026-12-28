import { readNotificationEnv } from '../../utils/notificationDispatch'

/**
 * `GET /api/notifications/status` — qué ofrece esta instalación (TRY-35).
 *
 * El panel lo usa para saber si existe el servidor de correo de Flowbit (y su
 * tope diario) y si se pueden guardar contraseñas SMTP. No expone ningún
 * secreto: solo banderas y el remitente público.
 */
export default defineEventHandler((event) => {
  setHeader(event, 'cache-control', 'no-store, max-age=0')
  const env = readNotificationEnv(event)
  const config = useRuntimeConfig(event)
  return {
    platform_available: env.platform !== null,
    platform_daily_limit: env.platform?.dailyLimit ?? null,
    platform_from_email: env.platform?.fromEmail ?? null,
    custom_smtp_available: env.encryptionKey !== null,
    dispatcher_available: Boolean(config.supabaseSecretKey)
  }
})
