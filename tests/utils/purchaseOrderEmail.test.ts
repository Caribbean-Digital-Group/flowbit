import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildPurchaseOrderEmail,
  DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE,
  parsePurchaseOrderEmailPayload,
  PURCHASE_ORDER_EMAIL_EVENT,
  PURCHASE_ORDER_EMAIL_MESSAGE_MAX,
  validatePurchaseOrderEmail
} from '../../app/utils/purchaseOrderEmail'
import { NOTIFICATION_EVENT_KEYS, NOTIFICATION_EVENT_LABELS } from '../../app/utils/notifications'

const row = {
  headline: 'Orden de compra PO-0007 enviada al proveedor',
  path: '/admin/orders/123',
  amount: '158.00',
  currency: 'MXN',
  actor_name: 'Comprador',
  purchase: {
    name: 'PO-0007', supplier: 'Ferretería <Uno>', order_date: '2027-01-02', delivery_date: '2027-01-15',
    payment_term: '30 días', terms: 'Entrega en planta\nSin parciales', tax_included: false,
    amount_untaxed: 150, amount_tax: 8, message: 'Hola\nUrge & gracias',
    lines: [
      { sku: 'PROV-9', description: 'Tornillo 1/4"', quantity: '10.500', uom: 'PZA', unit_price: 5, discount_percent: 10, subtotal: 47.25 },
      { sku: null, description: 'Flete', quantity: 1, uom: null, unit_price: 100, discount_percent: 0, subtotal: 100 }
    ]
  }
}
const payload = parsePurchaseOrderEmailPayload(row)!
const build = (extra: Partial<Parameters<typeof buildPurchaseOrderEmail>[0]> = {}) =>
  buildPurchaseOrderEmail({ payload, companyName: 'Acme & Co', ...extra })

describe('validatePurchaseOrderEmail', () => {
  it('acepta un correo con el mensaje sugerido o vacío', () => {
    expect(validatePurchaseOrderEmail(' ventas@proveedor.com ', DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE)).toBeNull()
    expect(validatePurchaseOrderEmail('ventas@proveedor.com', '')).toBeNull()
  })

  it('rechaza destinatarios múltiples, mensajes largos y enlaces', () => {
    for (const bad of ['', 'ventas', 'a@b.com, c@d.com', 'a@b.com\nBcc: c@d.com']) {
      expect(validatePurchaseOrderEmail(bad, ''), bad).toContain('correo válido')
    }
    expect(validatePurchaseOrderEmail('a@b.com', 'a'.repeat(PURCHASE_ORDER_EMAIL_MESSAGE_MAX + 1))).toContain('caracteres')
    expect(validatePurchaseOrderEmail('a@b.com', 'Ve HTTPS://otro.sitio')).toContain('enlaces')
  })
})

describe('buildPurchaseOrderEmail', () => {
  it('sin líneas no hay orden que mandar', () => {
    expect(parsePurchaseOrderEmailPayload(null)).toBeNull()
    expect(parsePurchaseOrderEmailPayload({ ...row, purchase: { ...row.purchase, lines: [] } })).toBeNull()
  })

  it('lleva líneas, código, fechas, totales y condiciones', () => {
    const email = build()
    expect(email.subject).toBe('Orden de compra PO-0007 de Acme & Co')
    for (const body of [email.html, email.text]) {
      expect(body).toContain('10.5 PZA × $5.00 · 10 % de descuento · Código PROV-9')
      expect(body).toContain('1 × $100.00')
      expect(body).toContain('$47.25')
      expect(body).toContain('15 de enero de 2027')
      expect(body).toContain('30 días')
      expect(body).toContain('$158.00')
      expect(body).toContain('Entrega en planta')
    }
  })

  it('no lleva enlaces ni nada interno', () => {
    const { html, text } = build()
    expect(html).not.toContain('<a ')
    for (const body of [html, text]) expect(body).not.toMatch(/https?:|\/admin|Bit\b|Comprador|undefined|null/)
  })

  it('escapa lo que escribe el equipo', () => {
    const { html } = build()
    expect(html).toContain('Hola, Ferretería &lt;Uno&gt;:')
    expect(html).toContain('Hola<br>Urge &amp; gracias')
    expect(html).toContain('Entrega en planta<br>Sin parciales')
  })

  it('usa el mensaje sugerido y omite lo que falta', () => {
    const { text } = build({ payload: { ...payload, message: null, deliveryDate: null, paymentTerm: null, terms: null } })
    expect(text).toContain(DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE)
    expect(text).not.toMatch(/Entrega esperada|Condiciones de pago|Términos/)
  })

  it('aclara si los precios incluyen impuestos', () => {
    expect(build().text).toContain('no incluyen impuestos')
    expect(build({ payload: { ...payload, taxIncluded: true } }).text).toContain('precios unitarios incluyen impuestos')
  })
})

describe('evento de la cola', () => {
  it('existe en la migración y tiene etiqueta, pero no es un aviso que se active', () => {
    const sql = readFileSync(join(__dirname, '../../supabase/migrations/20270102100000_email_purchase_order_to_supplier.sql'), 'utf8')
    expect(sql).toContain(`'${PURCHASE_ORDER_EMAIL_EVENT}', 'team_invitation'`)
    expect(NOTIFICATION_EVENT_LABELS[PURCHASE_ORDER_EMAIL_EVENT]).toBeTruthy()
    expect(NOTIFICATION_EVENT_KEYS as string[]).not.toContain(PURCHASE_ORDER_EMAIL_EVENT)
  })
})
