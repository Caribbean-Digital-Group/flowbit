/**
 * Bitácora de pagos en línea del storefront (TRY-72).
 *
 * Parte pura y compartida entre el servidor (que registra los eventos de
 * Stripe con `record_storefront_payment_event`) y el panel «Pagos en línea»
 * de `/admin/storefront`: resultados, motivos, etiquetas y el estado del
 * webhook («Webhook sin eventos en 7 días»).
 *
 * Documentado en `docs/storefront-stripe.md` («Bitácora de pagos en línea»).
 */

import type { Tables } from '../../types/database.types'

export const PAYMENT_EVENT_RESULTS = ['applied', 'already_paid', 'ignored', 'error'] as const
export type PaymentEventResult = (typeof PAYMENT_EVENT_RESULTS)[number]

export const PAYMENT_EVENT_SOURCES = ['webhook', 'status'] as const
export type PaymentEventSource = (typeof PAYMENT_EVENT_SOURCES)[number]

/** `event_type` de los eventos que registra la verificación al regresar del pago. */
export const STATUS_CHECK_EVENT_TYPE = 'status_check'

/** `event_type` de un evento del webhook cuya firma no se pudo verificar (no se lee el payload). */
export const UNVERIFIED_EVENT_TYPE = 'unverified'

/** Motivos que escribe el servidor. Texto corto y estable, sin datos del cliente. */
export const PAYMENT_EVENT_REASONS = {
  invalidSignature: 'invalid_signature',
  webhookSecretMissing: 'webhook_secret_missing',
  unhandledEventType: 'unhandled_event_type',
  notPaid: 'not_paid',
  missingOrder: 'missing_order',
  orderNotInStore: 'order_not_in_store',
  rpcUnavailable: 'rpc_unavailable',
  stripeApiError: 'stripe_api_error'
} as const

export const PAYMENT_EVENT_RESULT_LABELS: Record<PaymentEventResult, string> = {
  applied: 'Pago registrado',
  already_paid: 'Ya estaba pagada',
  ignored: 'Ignorado',
  error: 'Error'
}

export const PAYMENT_EVENT_RESULT_VARIANTS: Record<PaymentEventResult, 'primary' | 'success' | 'warning' | 'danger'> = {
  applied: 'success',
  already_paid: 'primary',
  ignored: 'warning',
  error: 'danger'
}

export const PAYMENT_EVENT_SOURCE_LABELS: Record<PaymentEventSource, string> = {
  webhook: 'Webhook de Stripe',
  status: 'Regreso del cliente'
}

const REASON_LABELS: Record<string, string> = {
  invalid_signature: 'La firma no coincide: revisa el signing secret (whsec_…) del webhook.',
  webhook_secret_missing: 'Llegó un evento, pero la tienda no tiene signing secret del webhook.',
  unhandled_event_type: 'Tipo de evento que la tienda no usa.',
  not_paid: 'La sesión aún no está pagada.',
  missing_order: 'El evento no trae la orden de la tienda.',
  order_not_in_store: 'La orden no es de esta tienda o ya no existe.',
  rpc_unavailable: 'No se pudo contactar la base de datos; Stripe reintentará.',
  stripe_api_error: 'No se pudo consultar la sesión en Stripe.',
  currency_mismatch: 'La moneda del pago no coincide con la de la orden.'
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  'checkout.session.completed': 'Pago completado',
  'checkout.session.async_payment_succeeded': 'Pago diferido acreditado',
  [STATUS_CHECK_EVENT_TYPE]: 'Verificación al regresar',
  [UNVERIFIED_EVENT_TYPE]: 'Evento sin verificar'
}

export const isPaymentEventResult = (value: unknown): value is PaymentEventResult =>
  typeof value === 'string' && (PAYMENT_EVENT_RESULTS as readonly string[]).includes(value)

export const isPaymentEventSource = (value: unknown): value is PaymentEventSource =>
  typeof value === 'string' && (PAYMENT_EVENT_SOURCES as readonly string[]).includes(value)

/** Fila de `storefront_payment_event` con `result` y `source` estrechados. */
export type StorefrontPaymentEventRow = Omit<Tables<'storefront_payment_event'>, 'result' | 'source'> & {
  result: PaymentEventResult
  source: PaymentEventSource
}

/** Normaliza una fila de la base: un valor desconocido cae en `error` / `webhook`. */
export const toStorefrontPaymentEventRow = (row: Tables<'storefront_payment_event'>): StorefrontPaymentEventRow => ({
  ...row,
  result: isPaymentEventResult(row.result) ? row.result : 'error',
  source: isPaymentEventSource(row.source) ? row.source : 'webhook'
})

export const paymentEventReasonLabel = (reason: string | null | undefined): string => {
  if (!reason) return ''
  return REASON_LABELS[reason] ?? reason
}

export const paymentEventTypeLabel = (eventType: string): string => EVENT_TYPE_LABELS[eventType] ?? eventType

/** Respuesta de `mark_storefront_order_paid` (ver `server/utils/storefrontStripe.ts`). */
export interface MarkPaidResponse {
  status: string
  already_paid?: boolean
  code?: string
}

/** Traduce la respuesta de `mark_storefront_order_paid` al resultado de la bitácora. */
export const paymentEventFromMarkPaid = (
  response: MarkPaidResponse | null | undefined
): { result: PaymentEventResult; reason: string | null } => {
  if (!response) return { result: 'error', reason: PAYMENT_EVENT_REASONS.rpcUnavailable }
  if (response.status === 'ok') {
    return response.already_paid
      ? { result: 'already_paid', reason: null }
      : { result: 'applied', reason: null }
  }
  if (response.status === 'not_found') return { result: 'ignored', reason: PAYMENT_EVENT_REASONS.orderNotInStore }
  return { result: 'error', reason: response.code || response.status || null }
}

export type WebhookHealth = 'off' | 'not_configured' | 'stale' | 'failing' | 'ok'

export const WEBHOOK_STALE_DAYS = 7

export interface WebhookHealthInput {
  stripeEnabled: boolean
  webhookSecretSet: boolean
  /** Último evento registrado por el webhook (cualquier resultado). */
  lastWebhookEvent: { created_at: string | null; result: PaymentEventResult } | null
  now?: Date
  staleDays?: number
}

/**
 * Estado del webhook para el indicador del panel:
 *  · `off`            → Stripe apagado: no se muestra nada.
 *  · `not_configured` → Stripe activo sin signing secret.
 *  · `stale`          → Stripe activo y el webhook sin eventos en `staleDays` días.
 *  · `failing`        → el último evento del webhook terminó en error.
 *  · `ok`             → hay eventos recientes y el último no falló.
 */
export const webhookHealth = ({
  stripeEnabled,
  webhookSecretSet,
  lastWebhookEvent,
  now = new Date(),
  staleDays = WEBHOOK_STALE_DAYS
}: WebhookHealthInput): WebhookHealth => {
  if (!stripeEnabled) return 'off'
  if (!webhookSecretSet) return 'not_configured'
  const lastAt = lastWebhookEvent?.created_at ? new Date(lastWebhookEvent.created_at).getTime() : Number.NaN
  if (!lastWebhookEvent || Number.isNaN(lastAt)) return 'stale'
  if (now.getTime() - lastAt > staleDays * 24 * 60 * 60 * 1000) return 'stale'
  return lastWebhookEvent.result === 'error' ? 'failing' : 'ok'
}
