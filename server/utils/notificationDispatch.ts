import { lookup } from 'node:dns/promises'
import type { H3Event } from 'h3'
import nodemailer, { type Transporter } from 'nodemailer'
import {
  buildNotificationEmail,
  parseNotificationPayload,
  type BitEmailEvent,
  type NotificationEmail
} from '../../app/utils/notifications'
import { QUOTE_EXPIRY_NOTICE_DAYS } from '../../app/utils/quote'
import { buildQuoteCustomerEmail, parseQuoteEmailPayload, QUOTE_CUSTOMER_EMAIL_EVENT } from '../../app/utils/quoteEmail'
import { buildPurchaseOrderEmail, parsePurchaseOrderEmailPayload, PURCHASE_ORDER_EMAIL_EVENT } from '../../app/utils/purchaseOrderEmail'
import { buildTeamInvitationEmail, parseTeamInvitationPayload, TEAM_INVITATION_EVENT } from '../../app/utils/teamInvitationEmail'
import { callStorefrontServiceRpc } from './storefrontStripe'
import { resolvePublicBaseUrl } from './publicBaseUrl'
import { decryptSecret, isUsableEncryptionKey } from './secretBox'
import {
  classifySendError,
  isPrivateAddress,
  readPlatformSmtpConfig,
  resolveDeliveryPlan,
  retryDelaySeconds,
  type ClaimedNotification,
  type PlatformSmtpConfig
} from './notificationDelivery'

/**
 * Despacho de la cola `notification_outbox` (TRY-35).
 *
 * 0. Solo en el lote del cron: `enqueue_expiring_quote_notifications` encola
 *    las cotizaciones por vencer (TRY-124), una vez por cotización y vigencia.
 * 1. `claim_notification_batch` (service_role) toma los avisos listos y los
 *    marca `sending`, con la configuración de envío de cada empresa.
 * 2. Por aviso: se decide servidor (Flowbit o SMTP propio), se arma el correo
 *    con la plantilla de `app/utils/notifications.ts` (o la de `quoteEmail.ts` si
 *    es una cotización para el cliente, TRY-127, `purchaseOrderEmail.ts` si es una
 *    orden de compra para el proveedor, TRY-145, o `teamInvitationEmail.ts` si
 *    invita a alguien al equipo, TRY-141) y se envía con nodemailer.
 * 3. `complete_notification` lo cierra: `sent`, `skipped` (sin servidor o tope
 *    diario) o `failed` (con reintento exponencial si el error es temporal).
 *
 * Lo invocan la función programada de Netlify y el panel (prueba, reenvío,
 * cotización u orden de compra por correo e invitación al equipo).
 */

export interface NotificationEnv {
  platform: PlatformSmtpConfig | null
  encryptionKey: string | null
  dispatchToken: string
}

/** Variables de entorno en tiempo de ejecución, con runtimeConfig como respaldo. */
export const readNotificationEnv = (event: H3Event): NotificationEnv => {
  const config = useRuntimeConfig(event)
  const fromConfig = (config.notifications ?? {}) as Record<string, string | undefined>
  const env: Record<string, string | undefined> = { ...fromConfig }
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('NOTIFICATIONS_') && value) env[key] = value
  }
  const key = env.NOTIFICATIONS_ENCRYPTION_KEY
  return {
    platform: readPlatformSmtpConfig(env),
    encryptionKey: isUsableEncryptionKey(key) ? key : null,
    dispatchToken: env.NOTIFICATIONS_DISPATCH_TOKEN?.trim() ?? ''
  }
}

export interface DispatchResult {
  id: string
  status: 'sent' | 'skipped' | 'failed' | 'retry'
  error?: string
}

/** El nombre del SMTP propio no puede resolver a la red interna (SSRF). */
const resolvesToPrivateNetwork = async (host: string): Promise<boolean> => {
  try {
    const addresses = await lookup(host, { all: true })
    return addresses.some(a => isPrivateAddress(a.address))
  } catch {
    // Si no resuelve, nodemailer fallará con un error claro (ENOTFOUND).
    return false
  }
}

const complete = (
  event: H3Event,
  id: string,
  status: 'sent' | 'skipped' | 'failed',
  error: string | null,
  mode: string,
  retryInSeconds: number | null
) =>
  callStorefrontServiceRpc<null>(event, 'complete_notification', {
    p_id: id,
    p_status: status,
    p_error: error,
    p_delivery_mode: mode,
    p_retry_in_seconds: retryInSeconds
  })

/** Correo de un aviso. `null` si va hacia otra persona y falta lo que hay que mandarle. */
const buildEmail = (row: ClaimedNotification, baseUrl: string): NotificationEmail | null => {
  if (row.event_type === QUOTE_CUSTOMER_EMAIL_EVENT) {
    const payload = parseQuoteEmailPayload(row.payload)
    if (!payload || !baseUrl) return null
    return buildQuoteCustomerEmail({
      payload,
      companyName: row.company.name,
      logoUrl: row.company.logo_url,
      primaryColor: row.company.primary_color,
      baseUrl
    })
  }
  if (row.event_type === PURCHASE_ORDER_EMAIL_EVENT) {
    const payload = parsePurchaseOrderEmailPayload(row.payload)
    if (!payload) return null
    return buildPurchaseOrderEmail({
      payload,
      companyName: row.company.name,
      logoUrl: row.company.logo_url,
      primaryColor: row.company.primary_color
    })
  }
  if (row.event_type === TEAM_INVITATION_EVENT) {
    const payload = parseTeamInvitationPayload(row.payload)
    const recipient = row.recipients[0]
    if (!payload || !recipient || !baseUrl) return null
    return buildTeamInvitationEmail({
      payload,
      recipient,
      companyName: row.company.name,
      logoUrl: row.company.logo_url,
      primaryColor: row.company.primary_color,
      baseUrl
    })
  }
  return buildNotificationEmail({
    eventType: row.event_type as BitEmailEvent,
    payload: parseNotificationPayload(row.payload),
    companyId: row.company_id,
    companyName: row.company.name,
    primaryColor: row.company.primary_color,
    baseUrl
  })
}

export const dispatchNotifications = async (
  event: H3Event,
  options: { limit?: number; onlyId?: string | null } = {}
): Promise<DispatchResult[] | null> => {
  const env = readNotificationEnv(event)

  // Lote del cron: antes de enviar, encola las cotizaciones por vencer (TRY-124).
  // Es idempotente (dedupe_key por cotización y vigencia); si falla, el envío sigue.
  if (!options.onlyId) {
    const queued = await callStorefrontServiceRpc<number>(event, 'enqueue_expiring_quote_notifications', {
      p_days: QUOTE_EXPIRY_NOTICE_DAYS
    })
    if (queued === null) console.error('No se pudieron encolar los avisos de cotizaciones por vencer')
  }

  const rows = await callStorefrontServiceRpc<ClaimedNotification[]>(event, 'claim_notification_batch', {
    p_limit: options.limit ?? 20,
    p_only_id: options.onlyId ?? null
  })
  if (rows === null) return null

  const config = useRuntimeConfig(event)
  const baseUrl = resolvePublicBaseUrl({
    siteUrl: config.public.siteUrl,
    forwardedHost: getHeader(event, 'x-forwarded-host'),
    host: getHeader(event, 'host'),
    forwardedProto: getHeader(event, 'x-forwarded-proto')
  })

  const transports = new Map<string, Transporter>()
  const results: DispatchResult[] = []

  try {
    for (const row of rows) {
      const plan = resolveDeliveryPlan(row, env.platform, ciphertext =>
        env.encryptionKey ? decryptSecret(ciphertext, env.encryptionKey) : null)

      if (!plan.ok) {
        await complete(event, row.id, plan.status, plan.reason, plan.mode, null)
        results.push({ id: row.id, status: plan.status, error: plan.reason })
        continue
      }

      if (plan.mode === 'smtp' && await resolvesToPrivateNetwork(plan.transport.host)) {
        const reason = 'El servidor SMTP apunta a una red interna y no se permite.'
        await complete(event, row.id, 'failed', reason, plan.mode, null)
        results.push({ id: row.id, status: 'failed', error: reason })
        continue
      }

      const email = buildEmail(row, baseUrl)
      if (!email) {
        const reason = row.event_type === TEAM_INVITATION_EVENT
          ? 'No se pudo armar el enlace de la invitación. Reenvíala desde Equipo.'
          : row.event_type === PURCHASE_ORDER_EMAIL_EVENT
            ? 'No se pudo armar la orden de compra. Envíala de nuevo desde la orden.'
            : 'No se pudo armar el enlace de la cotización. Envíala de nuevo desde la orden.'
        await complete(event, row.id, 'failed', reason, plan.mode, null)
        results.push({ id: row.id, status: 'failed', error: reason })
        continue
      }

      let transport = transports.get(plan.transportKey)
      if (!transport) {
        transport = nodemailer.createTransport({
          ...plan.transport,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000
        })
        transports.set(plan.transportKey, transport)
      }

      try {
        await transport.sendMail({
          from: plan.from,
          to: row.recipients,
          ...(plan.replyTo ? { replyTo: plan.replyTo } : {}),
          subject: email.subject,
          html: email.html,
          text: email.text,
          headers: { 'X-Flowbit-Notification': row.event_type }
        })
        await complete(event, row.id, 'sent', null, plan.mode, null)
        results.push({ id: row.id, status: 'sent' })
      } catch (error) {
        const classified = classifySendError(error)
        // Los correos de prueba no se reintentan: la persona espera el resultado ahora.
        const retryIn = classified.retry && row.event_type !== 'test' ? retryDelaySeconds(row.attempts) : null
        await complete(event, row.id, 'failed', classified.message, plan.mode, retryIn)
        results.push({ id: row.id, status: retryIn !== null && row.attempts < 5 ? 'retry' : 'failed', error: classified.message })
      }
    }
  } finally {
    for (const transport of transports.values()) transport.close()
  }

  return results
}

/** Llama un RPC con el JWT de la persona (el RPC valida su rol en la empresa). */
export const callUserRpc = async <T>(
  event: H3Event,
  accessToken: string,
  fn: string,
  args: Record<string, unknown>
): Promise<{ data: T | null; error: string | null; status: number }> => {
  const config = useRuntimeConfig(event)
  const supabaseUrl = String(config.public.supabaseUrl ?? '').replace(/\/$/, '')
  const publishableKey = String(config.public.supabasePublishableKey ?? '')
  if (!supabaseUrl || !publishableKey) return { data: null, error: 'Supabase no está configurado', status: 503 }

  const response = await $fetch.raw<T>(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: args,
    timeout: 8000,
    ignoreResponseError: true
  })
  if (response.status >= 200 && response.status < 300) {
    return { data: (response._data ?? null) as T | null, error: null, status: response.status }
  }
  const body = response._data as { message?: string } | undefined
  return { data: null, error: body?.message ?? `HTTP ${response.status}`, status: response.status }
}
