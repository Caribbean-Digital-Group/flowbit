/**
 * Correo de la cotización para el cliente (TRY-127) — parte pura, compartida por
 * el panel (`Quote/EmailForm.vue`) y el servidor (`/api/notifications/dispatch`).
 *
 * A diferencia de los avisos internos, no lo firma Bit: lo recibe un cliente y
 * habla la empresa. Lo encola `order_quote_send_email`, que repite estas
 * validaciones; si cambias una regla, cambia también la migración
 * `20261225120000_email_quote_to_customer.sql`. Documentado en `docs/notifications.md`.
 */

import { escapeHtml, safeImageUrl } from './html'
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

export interface QuoteCustomerEmailInput {
  payload: QuoteEmailPayload
  companyName: string
  logoUrl?: string | null
  primaryColor?: string | null
  /** URL pública de la plataforma, sin la cual no hay enlace que mandar. */
  baseUrl: string
}

const EMAIL_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

/** Asunto, HTML y texto plano. Tablas y estilos en línea, como los avisos internos. */
export const buildQuoteCustomerEmail = (input: QuoteCustomerEmailInput): NotificationEmail => {
  const { payload, companyName } = input
  const color = input.primaryColor && /^#[0-9a-f]{6}$/i.test(input.primaryColor) ? input.primaryColor : '#6366f1'
  const link = buildQuoteUrl(input.baseUrl, payload.token)
  const total = formatQuoteMoney(payload.amount, payload.currency)
  const greeting = payload.customer ? `Hola, ${payload.customer}:` : 'Hola:'
  const message = payload.message ?? DEFAULT_QUOTE_EMAIL_MESSAGE
  const help = 'Desde el enlace puedes revisarla, imprimirla y aceptarla o rechazarla. No necesitas crear una cuenta.'
  const footer = `${companyName} te envió este correo con Flowbit. Si no esperabas una cotización, puedes ignorarlo.`
  const details = [
    { label: 'Cotización', value: payload.name },
    { label: 'Total', value: total },
    ...(payload.validUntil ? [{ label: 'Vigente hasta', value: formatQuoteDate(payload.validUntil) }] : [])
  ]

  const subject = `Cotización ${payload.name} de ${companyName}`.replace(/\s+/g, ' ').slice(0, 200)
  // Los clientes de correo no muestran imágenes `data:`; solo se usa un logo con URL https.
  const logo = input.logoUrl && /^https:\/\//i.test(input.logoUrl.trim()) ? safeImageUrl(input.logoUrl) : ''

  const detailRows = details.map((d, i) => `
            <tr>
              <td style="padding:10px 16px;${i ? 'border-top:1px solid #e2e8f0;' : ''}color:#64748b;font-size:13px;width:42%;">${escapeHtml(d.label)}</td>
              <td style="padding:10px 16px;${i ? 'border-top:1px solid #e2e8f0;' : ''}color:#1e293b;font-size:14px;font-weight:600;">${escapeHtml(d.value)}</td>
            </tr>`).join('')

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:${EMAIL_FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(`Total: ${total}`)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;">
        <tr><td style="background:#ffffff;border-top:6px solid ${color};border-radius:16px;padding:28px;">
          ${logo ? `<img src="${logo}" height="44" alt="" style="display:block;height:44px;max-width:220px;border:0;margin-bottom:12px;">` : ''}
          <div style="font-size:17px;font-weight:700;color:#1e293b;">${escapeHtml(companyName)}</div>
          <p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
          <p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;border-collapse:separate;">${detailRows}
          </table>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="border-radius:12px;background:${color};">
            <a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 26px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:12px;">Ver cotización</a>
          </td></tr></table>
          <p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(help)}</p>
          <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#94a3b8;word-break:break-all;">Si el botón no funciona, copia este enlace: ${escapeHtml(link)}</p>
        </td></tr>
        <tr><td style="padding:18px 28px 0;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;">${escapeHtml(footer)}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const text = [
    companyName,
    '',
    greeting,
    '',
    message,
    '',
    ...details.map(d => `${d.label}: ${d.value}`),
    '',
    `Ver cotización: ${link}`,
    '',
    help,
    '',
    footer
  ].join('\n')

  return { subject, html, text }
}
