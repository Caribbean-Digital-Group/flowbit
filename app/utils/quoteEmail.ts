/**
 * Correo de la cotización para el cliente (TRY-127) — parte pura, compartida por
 * el panel (`Quote/EmailForm.vue`) y el servidor (`/api/notifications/dispatch`).
 *
 * A diferencia de los avisos internos, no lo firma Bit: lo recibe un cliente y
 * habla la empresa. Lo encola `order_quote_send_email`, que repite estas
 * validaciones; si cambias una regla, cambia también la migración
 * `20261225120000_email_quote_to_customer.sql`. Documentado en `docs/notifications.md`.
 */

import { buildCompanyEmail, type CompanyEmailBrand } from './companyEmail'
import { isValidEmail, type NotificationEmail } from './notifications'
import { buildQuoteUrl, formatQuoteDate, formatQuoteMoney, isQuoteToken } from './quote'

/** Evento de la cola. No aparece en el catálogo de avisos: lo dispara una persona. */
export const QUOTE_CUSTOMER_EMAIL_EVENT = 'quote_sent_to_customer'

export const QUOTE_EMAIL_MESSAGE_MAX = 1000

export const DEFAULT_QUOTE_EMAIL_MESSAGE =
  'Te compartimos la cotización que nos pediste. Si tienes alguna duda o quieres ajustar algo, responde a este correo.'

/** Error en español del formulario, o `null` si se puede enviar. */
export const validateQuoteEmail = (recipient: string, message: string): string | null => {
  if (!isValidEmail(recipient.trim())) return 'Escribe un correo válido para el cliente.'
  if (message.trim().length > QUOTE_EMAIL_MESSAGE_MAX) return `El mensaje admite hasta ${QUOTE_EMAIL_MESSAGE_MAX} caracteres.`
  if (/https?:\/\/|www\./i.test(message)) return 'El mensaje no puede llevar enlaces: el de la cotización ya va incluido.'
  return null
}

/** Lo que guarda `order_quote_send_email` en `notification_outbox.payload`. */
export interface QuoteEmailPayload {
  name: string
  token: string
  validUntil: string | null
  customer: string | null
  message: string | null
  amount: number
  currency: string | null
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const asText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** Lee el JSON de la base sin confiar en su forma. `null` si no hay un enlace válido que mandar. */
export const parseQuoteEmailPayload = (value: unknown): QuoteEmailPayload | null => {
  const payload = asRecord(value)
  const quote = asRecord(payload.quote)
  if (!isQuoteToken(quote.token)) return null
  const amount = Number(payload.amount ?? 0)
  return {
    name: asText(quote.name) ?? 'Cotización',
    token: quote.token,
    validUntil: asText(quote.valid_until),
    customer: asText(quote.customer),
    message: asText(quote.message),
    amount: Number.isFinite(amount) ? amount : 0,
    currency: asText(payload.currency)
  }
}

export interface QuoteCustomerEmailInput extends CompanyEmailBrand {
  payload: QuoteEmailPayload
  /** URL pública de la plataforma, sin la cual no hay enlace que mandar. */
  baseUrl: string
}

export const buildQuoteCustomerEmail = (input: QuoteCustomerEmailInput): NotificationEmail => {
  const { payload, companyName } = input
  const total = formatQuoteMoney(payload.amount, payload.currency)
  return buildCompanyEmail({
    companyName,
    logoUrl: input.logoUrl,
    primaryColor: input.primaryColor,
    subject: `Cotización ${payload.name} de ${companyName}`,
    preview: `Total: ${total}`,
    greeting: payload.customer ? `Hola, ${payload.customer}:` : 'Hola:',
    message: payload.message ?? DEFAULT_QUOTE_EMAIL_MESSAGE,
    details: [
      { label: 'Cotización', value: payload.name },
      { label: 'Total', value: total },
      ...(payload.validUntil ? [{ label: 'Vigente hasta', value: formatQuoteDate(payload.validUntil) }] : [])
    ],
    cta: { label: 'Ver cotización', link: buildQuoteUrl(input.baseUrl, payload.token) },
    help: 'Desde el enlace puedes revisarla, imprimirla y aceptarla o rechazarla. No necesitas crear una cuenta.',
    footer: `${companyName} te envió este correo con Flowbit. Si no esperabas una cotización, puedes ignorarlo.`
  })
}
