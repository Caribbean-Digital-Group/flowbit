import { isIP } from 'node:net'
import {
  isValidEmail,
  SMTP_ALLOWED_PORTS,
  type NotificationDeliveryMode,
  type SmtpSecurity
} from '../../app/utils/notifications'

/**
 * Decide por dónde sale cada aviso (TRY-35): servidor de Flowbit o SMTP propio
 * de la empresa. Funciones puras (sin h3 ni nodemailer) para probarlas con
 * Vitest; el envío real está en `notificationDispatch.ts`.
 */

/** Fila que devuelve el RPC `claim_notification_batch`. */
export interface ClaimedNotification {
  id: string
  company_id: string
  event_type: string
  payload: unknown
  recipients: string[]
  attempts: number
  company: {
    name: string
    email: string | null
    logo_url: string | null
    primary_color: string | null
  }
  settings: {
    delivery_mode: NotificationDeliveryMode
    smtp_host: string | null
    smtp_port: number | null
    smtp_security: SmtpSecurity
    smtp_username: string | null
    smtp_from_email: string | null
    smtp_from_name: string | null
    reply_to: string | null
    password_ciphertext: string | null
  }
  platform_sent_24h: number
}

/** Servidor de correo de la plataforma, por variables de entorno. */
export interface PlatformSmtpConfig {
  host: string
  port: number
  security: SmtpSecurity
  user: string
  password: string
  fromEmail: string
  fromName: string
  dailyLimit: number
}

export interface SmtpTransportOptions {
  host: string
  port: number
  secure: boolean
  requireTLS: boolean
  ignoreTLS: boolean
  auth?: { user: string; pass: string }
}

export type DeliveryPlan =
  | {
      ok: true
      mode: NotificationDeliveryMode
      transport: SmtpTransportOptions
      from: { name: string; address: string }
      replyTo: string | null
      /** Clave para reutilizar la conexión entre avisos del mismo lote. */
      transportKey: string
    }
  | { ok: false; mode: NotificationDeliveryMode; status: 'skipped' | 'failed'; reason: string }

const DEFAULT_PLATFORM_DAILY_LIMIT = 50

const parseSecurity = (value: string | undefined, port: number): SmtpSecurity => {
  if (value === 'ssl' || value === 'starttls' || value === 'none') return value
  return port === 465 ? 'ssl' : 'starttls'
}

/** Lee la configuración del servidor de Flowbit. `null` si falta algo esencial. */
export const readPlatformSmtpConfig = (env: Record<string, string | undefined>): PlatformSmtpConfig | null => {
  const host = env.NOTIFICATIONS_SMTP_HOST?.trim()
  const fromEmail = env.NOTIFICATIONS_FROM_EMAIL?.trim()
  const port = Number(env.NOTIFICATIONS_SMTP_PORT || 587)
  if (!host || !fromEmail || !isValidEmail(fromEmail) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null
  }
  const limit = Number(env.NOTIFICATIONS_PLATFORM_DAILY_LIMIT)
  return {
    host,
    port,
    security: parseSecurity(env.NOTIFICATIONS_SMTP_SECURITY?.trim(), port),
    user: env.NOTIFICATIONS_SMTP_USER?.trim() ?? '',
    password: env.NOTIFICATIONS_SMTP_PASSWORD ?? '',
    fromEmail,
    fromName: env.NOTIFICATIONS_FROM_NAME?.trim() || 'Flowbit',
    dailyLimit: Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_PLATFORM_DAILY_LIMIT
  }
}

const toTransport = (host: string, port: number, security: SmtpSecurity, user: string, pass: string): SmtpTransportOptions => ({
  host,
  port,
  secure: security === 'ssl',
  requireTLS: security === 'starttls',
  ignoreTLS: security === 'none',
  ...(user ? { auth: { user, pass } } : {})
})

/** Nombre visible del remitente, sin comillas ni saltos que rompan el encabezado. */
export const sanitizeDisplayName = (value: string): string =>
  value.replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

const PRIVATE_V4 = [
  /^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^22[4-9]\./, /^2[3-5]\d\./
]

/** IP de red interna, loopback, enlace local o multicast (no debe usarse como SMTP propio). */
export const isPrivateAddress = (address: string): boolean => {
  const version = isIP(address)
  if (version === 4) return PRIVATE_V4.some(re => re.test(address))
  if (version === 6) {
    const a = address.toLowerCase()
    if (a === '::' || a === '::1') return true
    if (a.startsWith('::ffff:')) return isPrivateAddress(a.slice(7))
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(a)
  }
  return false
}

/** Rechaza nombres que apuntan a la propia máquina o a la red interna sin resolver DNS. */
export const isBlockedSmtpHost = (host: string): boolean => {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true
  return isIP(h) !== 0 && isPrivateAddress(h)
}

export const resolveDeliveryPlan = (
  row: ClaimedNotification,
  platform: PlatformSmtpConfig | null,
  decryptPassword: (ciphertext: string) => string | null
): DeliveryPlan => {
  const s = row.settings
  const companyName = sanitizeDisplayName(row.company.name || 'Flowbit')
  const replyTo = [s.reply_to, row.company.email].find((v): v is string => !!v && isValidEmail(v)) ?? null

  if (s.delivery_mode === 'smtp') {
    const host = s.smtp_host?.trim() ?? ''
    const port = s.smtp_port ?? 0
    const fromEmail = s.smtp_from_email?.trim() ?? ''
    if (!host || !fromEmail || !isValidEmail(fromEmail)) {
      return { ok: false, mode: 'smtp', status: 'failed', reason: 'El SMTP propio está incompleto: revisa servidor y remitente.' }
    }
    if (!SMTP_ALLOWED_PORTS.includes(port)) {
      return { ok: false, mode: 'smtp', status: 'failed', reason: `Puerto SMTP no permitido (${port}). Usa ${SMTP_ALLOWED_PORTS.join(', ')}.` }
    }
    if (isBlockedSmtpHost(host)) {
      return { ok: false, mode: 'smtp', status: 'failed', reason: 'El servidor SMTP apunta a una red interna y no se permite.' }
    }
    const user = s.smtp_username?.trim() ?? ''
    let pass = ''
    if (user) {
      if (!s.password_ciphertext) {
        return { ok: false, mode: 'smtp', status: 'failed', reason: 'Falta la contraseña del SMTP propio.' }
      }
      const decrypted = decryptPassword(s.password_ciphertext)
      if (decrypted === null) {
        return {
          ok: false,
          mode: 'smtp',
          status: 'failed',
          reason: 'No se pudo leer la contraseña guardada. Vuelve a escribirla en Notificaciones.'
        }
      }
      pass = decrypted
    }
    return {
      ok: true,
      mode: 'smtp',
      transport: toTransport(host, port, s.smtp_security, user, pass),
      from: { name: sanitizeDisplayName(s.smtp_from_name?.trim() || companyName), address: fromEmail },
      replyTo: s.reply_to && isValidEmail(s.reply_to) ? s.reply_to : null,
      transportKey: `smtp:${row.company_id}`
    }
  }

  if (!platform) {
    return {
      ok: false,
      mode: 'platform',
      status: 'skipped',
      reason: 'El servidor de correo de Flowbit no está configurado en esta instalación. Configura un SMTP propio.'
    }
  }
  if (row.platform_sent_24h >= platform.dailyLimit) {
    return {
      ok: false,
      mode: 'platform',
      status: 'skipped',
      reason: `Se alcanzó el límite de ${platform.dailyLimit} correos por día del servidor de Flowbit. Configura un SMTP propio para enviar sin límite.`
    }
  }
  return {
    ok: true,
    mode: 'platform',
    transport: toTransport(platform.host, platform.port, platform.security, platform.user, platform.password),
    from: { name: sanitizeDisplayName(`${companyName} vía ${platform.fromName}`), address: platform.fromEmail },
    replyTo,
    transportKey: 'platform'
  }
}

/** Error de envío traducido, y si conviene reintentar. */
export interface ClassifiedSendError {
  message: string
  retry: boolean
}

export const classifySendError = (error: unknown): ClassifiedSendError => {
  const err = (error && typeof error === 'object' ? error : {}) as {
    code?: unknown
    responseCode?: unknown
    message?: unknown
  }
  const code = typeof err.code === 'string' ? err.code : ''
  const responseCode = typeof err.responseCode === 'number' ? err.responseCode : 0
  const raw = typeof err.message === 'string' ? err.message.slice(0, 300) : 'Error desconocido'

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return { message: `El servidor rechazó el usuario o la contraseña. (${raw})`, retry: false }
  }
  if (code === 'EENVELOPE' || (responseCode >= 550 && responseCode <= 554)) {
    return { message: `El servidor rechazó el remitente o los destinatarios. (${raw})`, retry: false }
  }
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ENOTFOUND'].includes(code)) {
    return {
      message: `No se pudo conectar con el servidor SMTP: revisa servidor, puerto y cifrado. (${raw})`,
      retry: code !== 'EDNS' && code !== 'ENOTFOUND'
    }
  }
  if (code === 'ETLS') {
    return { message: `Falló el cifrado con el servidor: prueba con otra opción de cifrado. (${raw})`, retry: false }
  }
  // 4xx = rechazo temporal del servidor (límite, greylisting…).
  if (responseCode >= 400 && responseCode < 500) return { message: raw, retry: true }
  return { message: raw, retry: true }
}

/** Espera antes del siguiente intento: 1, 2, 4, 8… minutos, hasta 1 hora. */
export const retryDelaySeconds = (attempt: number): number =>
  Math.min(60 * 2 ** Math.max(attempt - 1, 0), 3600)
