import type { H3Event } from 'h3'
import type { PaymentEventResult, PaymentEventSource } from '../../app/utils/storefrontPaymentEvents'

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Utilidades del backend para la integración de Stripe en el storefront.
 *
 * Las credenciales de Stripe viven por empresa en storefront_settings y solo
 * se leen mediante RPCs SECURITY DEFINER otorgados exclusivamente a
 * service_role, por lo que estos helpers requieren SUPABASE_SECRET_KEY en el
 * entorno del servidor. Nada de esto se ejecuta ni se expone en el cliente.
 */

export interface StripeOrderContext {
  status: string
  config?: {
    enabled: boolean
    secret_key: string | null
    store_name: string | null
  }
  order?: {
    id: string
    company_id: string
    order_ref: string
    amount_total: number
    currency: string
    payment_status: string
    payment_provider: string | null
    stripe_session_id: string | null
    customer_email: string | null
    customer_name: string | null
  }
}

export interface StripeStoreConfig {
  status: string
  company_id?: string
  enabled?: boolean
  secret_key?: string | null
  webhook_secret?: string | null
}

/** Llama un RPC de Supabase con la clave service_role (solo servidor). */
export const callStorefrontServiceRpc = async <T>(
  event: H3Event,
  fn: string,
  args: Record<string, unknown>,
  timeout = 8000
): Promise<T | null> => {
  const config = useRuntimeConfig(event)
  const supabaseUrl = config.public.supabaseUrl
  const serviceKey = config.supabaseSecretKey

  if (!supabaseUrl || !serviceKey) {
    console.error(`Cannot call ${fn}: SUPABASE_SECRET_KEY is not configured`)
    return null
  }

  try {
    return await $fetch<T, string>(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json'
      },
      body: args,
      timeout
    })
  } catch (error) {
    console.error(`Error calling ${fn}:`, error)
    return null
  }
}

/** Evento para la bitácora de pagos en línea (TRY-72). Sin payload ni datos de tarjeta. */
export interface StorefrontPaymentEventEntry {
  companyId: string
  source: PaymentEventSource
  eventType: string
  result: PaymentEventResult
  reason?: string | null
  stripeEventId?: string | null
  sessionId?: string | null
  orderId?: string | null
  amount?: number | null
  currency?: string | null
}

/** Argumentos de `record_storefront_payment_event` a partir de un evento. */
export const toPaymentEventRpcArgs = (entry: StorefrontPaymentEventEntry): Record<string, unknown> => ({
  p_company_id: entry.companyId,
  p_source: entry.source,
  p_event_type: entry.eventType,
  p_result: entry.result,
  p_reason: entry.reason ?? null,
  p_stripe_event_id: entry.stripeEventId ?? null,
  p_session_id: entry.sessionId ?? null,
  p_order_id: entry.orderId && UUID_REGEX.test(entry.orderId) ? entry.orderId : null,
  p_amount: typeof entry.amount === 'number' && Number.isFinite(entry.amount) ? entry.amount : null,
  p_currency: entry.currency ? entry.currency.toUpperCase() : null
})

/**
 * Registra un evento en la bitácora de pagos en línea. Nunca lanza: un fallo
 * aquí no debe cambiar la respuesta a Stripe ni al cliente (solo console.error).
 */
export const logStorefrontPaymentEvent = async (
  event: H3Event,
  entry: StorefrontPaymentEventEntry
): Promise<void> => {
  try {
    const response = await callStorefrontServiceRpc<{ status: string }>(
      event,
      'record_storefront_payment_event',
      toPaymentEventRpcArgs(entry),
      3000
    )
    if (response && response.status !== 'ok' && response.status !== 'throttled') {
      console.error('Storefront payment event was not recorded:', response.status)
    }
  } catch (error) {
    console.error('Error recording storefront payment event:', error)
  }
}

/**
 * Resultado de `mark_storefront_order_paid`. Desde TRY-71 el RPC exige la
 * empresa de la tienda y responde `not_found` si la orden es de otra empresa
 * (o no existe): la regla multi-tenant vive en la base.
 */
export interface MarkStorefrontOrderPaidResult {
  status: 'ok' | 'not_found' | 'error' | string
  payment_status?: string
  already_paid?: boolean
  code?: string
}

/**
 * Qué responde el webhook a Stripe según el resultado del RPC:
 *  · `paid`      → pago registrado (o ya estaba).
 *  · `ignore`    → la orden no es de la tienda que firmó el evento o no existe;
 *                  200 para que Stripe no reintente un evento que nunca aplicará.
 *  · `retry`     → error transitorio o de datos; 500 para que Stripe reintente.
 */
export const classifyMarkPaidResult = (
  result: MarkStorefrontOrderPaidResult | null | undefined
): 'paid' | 'ignore' | 'retry' => {
  if (!result) return 'retry'
  if (result.status === 'ok') return 'paid'
  if (result.status === 'not_found') return 'ignore'
  return 'retry'
}

/** Valida el shape del slug público de la tienda. */
export const isValidStorefrontSlug = (slug: unknown): slug is string =>
  typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug)

/** Monedas sin unidades decimales en Stripe (el resto usa centavos). */
const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga',
  'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf'
])

/** Convierte un monto decimal a la unidad mínima que espera Stripe. */
export const toStripeAmount = (amount: number, currency: string): number => {
  const code = currency.toLowerCase()
  return ZERO_DECIMAL_CURRENCIES.has(code)
    ? Math.round(amount)
    : Math.round(amount * 100)
}

/** Convierte un monto de Stripe (unidad mínima) a decimal. */
export const fromStripeAmount = (amount: number, currency: string): number => {
  const code = currency.toLowerCase()
  return ZERO_DECIMAL_CURRENCIES.has(code) ? amount : amount / 100
}
