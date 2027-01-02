/**
 * Correo de una orden de compra para el proveedor (TRY-145) — parte pura, compartida
 * por el panel (`Order/SupplierEmailPanel.vue`) y el servidor (`/api/notifications/dispatch`).
 *
 * Lleva la orden completa, sin enlace: el proveedor no necesita abrir nada. Lo encola
 * `purchase_order_send_email`, que repite estas validaciones; si cambias una regla,
 * cámbiala también en la base. Documentado en `docs/notifications.md`.
 */

import { buildCompanyEmail, type CompanyEmailBrand } from './companyEmail'
import { formatCalendarDate } from './dates'
import { isValidEmail, type NotificationEmail } from './notifications'
import { formatQuoteMoney } from './quote'

/** Evento de la cola. No aparece en el catálogo de avisos: lo dispara una persona. */
export const PURCHASE_ORDER_EMAIL_EVENT = 'purchase_order_sent_to_supplier'

export const PURCHASE_ORDER_EMAIL_MESSAGE_MAX = 1000

export const DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE =
  'Te compartimos nuestra orden de compra. Por favor confírmanos de recibido y la fecha de entrega respondiendo a este correo.'

/** Error en español del formulario, o `null` si se puede enviar. */
export const validatePurchaseOrderEmail = (recipient: string, message: string): string | null => {
  if (!isValidEmail(recipient.trim())) return 'Escribe un correo válido para el proveedor.'
  if (message.trim().length > PURCHASE_ORDER_EMAIL_MESSAGE_MAX) return `El mensaje admite hasta ${PURCHASE_ORDER_EMAIL_MESSAGE_MAX} caracteres.`
  if (/https?:\/\/|www\./i.test(message)) return 'El mensaje no puede llevar enlaces.'
  return null
}

export interface PurchaseOrderEmailLine {
  sku: string | null
  description: string
  quantity: number
  uom: string | null
  unitPrice: number
  discountPercent: number
  subtotal: number
}

/** Lo que guarda `purchase_order_send_email` en `notification_outbox.payload`. */
export interface PurchaseOrderEmailPayload {
  name: string
  supplier: string | null
  orderDate: string | null
  deliveryDate: string | null
  paymentTerm: string | null
  terms: string | null
  message: string | null
  taxIncluded: boolean
  untaxed: number
  tax: number
  total: number
  currency: string | null
  lines: PurchaseOrderEmailLine[]
}

const toRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const toText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const toAmount = (value: unknown): number => {
  const amount = Number(value ?? 0)
  return Number.isFinite(amount) ? amount : 0
}

/** Lee el JSON de la base sin confiar en su forma. `null` si no hay líneas que pedir. */
export const parsePurchaseOrderEmailPayload = (value: unknown): PurchaseOrderEmailPayload | null => {
  const payload = toRecord(value)
  const purchase = toRecord(payload.purchase)
  if (!Array.isArray(purchase.lines) || !purchase.lines.length) return null
  return {
    name: toText(purchase.name) ?? 'Orden de compra',
    supplier: toText(purchase.supplier),
    orderDate: toText(purchase.order_date),
    deliveryDate: toText(purchase.delivery_date),
    paymentTerm: toText(purchase.payment_term),
    terms: toText(purchase.terms),
    message: toText(purchase.message),
    taxIncluded: purchase.tax_included === true,
    untaxed: toAmount(purchase.amount_untaxed),
    tax: toAmount(purchase.amount_tax),
    total: toAmount(payload.amount),
    currency: toText(payload.currency),
    lines: purchase.lines.map((raw) => {
      const line = toRecord(raw)
      return {
        sku: toText(line.sku),
        description: toText(line.description) ?? 'Producto',
        quantity: toAmount(line.quantity),
        uom: toText(line.uom),
        unitPrice: toAmount(line.unit_price),
        discountPercent: toAmount(line.discount_percent),
        subtotal: toAmount(line.subtotal)
      }
    })
  }
}

const formatQuantity = (value: number): string =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 }).format(value)

export interface PurchaseOrderEmailInput extends CompanyEmailBrand {
  payload: PurchaseOrderEmailPayload
}

export const buildPurchaseOrderEmail = (input: PurchaseOrderEmailInput): NotificationEmail => {
  const { payload, companyName } = input
  const money = (value: number) => formatQuoteMoney(value, payload.currency)
  const date = (value: string) => formatCalendarDate(value, { dateStyle: 'long' })
  return buildCompanyEmail({
    companyName,
    logoUrl: input.logoUrl,
    primaryColor: input.primaryColor,
    subject: `Orden de compra ${payload.name} de ${companyName}`,
    preview: `${payload.lines.length === 1 ? '1 producto' : `${payload.lines.length} productos`} · Total: ${money(payload.total)}`,
    greeting: payload.supplier ? `Hola, ${payload.supplier}:` : 'Hola:',
    message: payload.message ?? DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE,
    items: payload.lines.map(line => ({
      title: line.description,
      note: [
        `${formatQuantity(line.quantity)}${line.uom ? ` ${line.uom}` : ''} × ${money(line.unitPrice)}`,
        line.discountPercent > 0 ? `${formatQuantity(line.discountPercent)} % de descuento` : '',
        line.sku ? `Código ${line.sku}` : ''
      ].filter(Boolean).join(' · '),
      amount: money(line.subtotal)
    })),
    details: [
      { label: 'Orden de compra', value: payload.name },
      ...(payload.orderDate ? [{ label: 'Fecha', value: date(payload.orderDate) }] : []),
      ...(payload.deliveryDate ? [{ label: 'Entrega esperada', value: date(payload.deliveryDate) }] : []),
      ...(payload.paymentTerm ? [{ label: 'Condiciones de pago', value: payload.paymentTerm }] : []),
      { label: 'Subtotal', value: money(payload.untaxed) },
      { label: 'Impuestos', value: money(payload.tax) },
      { label: 'Total', value: money(payload.total) }
    ],
    sections: payload.terms ? [{ title: 'Términos y condiciones', text: payload.terms }] : [],
    cta: null,
    help: payload.taxIncluded
      ? 'Los precios unitarios incluyen impuestos; el importe de cada producto, no.'
      : 'Los importes de cada producto no incluyen impuestos.',
    footer: `${companyName} te envió este correo con Flowbit. Si no esperabas una orden de compra, puedes ignorarlo.`
  })
}
