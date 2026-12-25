import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildQuoteCustomerEmail,
  DEFAULT_QUOTE_EMAIL_MESSAGE,
  parseQuoteEmailPayload,
  QUOTE_CUSTOMER_EMAIL_EVENT,
  QUOTE_EMAIL_MESSAGE_MAX,
  validateQuoteEmail
} from '../../app/utils/quoteEmail'
import { NOTIFICATION_EVENT_KEYS, NOTIFICATION_EVENT_LABELS } from '../../app/utils/notifications'

const TOKEN = 'a1'.repeat(32)

const row = {
  headline: 'Cotización SO-0007 enviada al cliente',
  path: '/admin/orders/123',
  amount: '1160.5',
  currency: 'MXN',
  quote: { name: 'SO-0007', token: TOKEN, valid_until: '2027-01-15', customer: 'Ana <b>', message: 'Hola\nSaludos & gracias' },
  actor_name: 'Vendedor'
}

describe('validateQuoteEmail', () => {
  it('acepta un correo con el mensaje sugerido o vacío', () => {
    expect(validateQuoteEmail(' ana@cliente.com ', DEFAULT_QUOTE_EMAIL_MESSAGE)).toBeNull()
    expect(validateQuoteEmail('ana@cliente.com', '')).toBeNull()
  })

  it('rechaza varios destinatarios y encabezados inyectados', () => {
    for (const bad of ['', 'ana', 'a@b.com, c@d.com', 'a@b.com\nBcc: c@d.com', 'Ana <a@b.com>']) {
      expect(validateQuoteEmail(bad, ''), bad).toContain('correo válido')
    }
  })

  it('rechaza mensajes largos o con enlaces', () => {
    expect(validateQuoteEmail('a@b.com', 'a'.repeat(QUOTE_EMAIL_MESSAGE_MAX))).toBeNull()
    expect(validateQuoteEmail('a@b.com', 'a'.repeat(QUOTE_EMAIL_MESSAGE_MAX + 1))).toContain('caracteres')
    expect(validateQuoteEmail('a@b.com', 'Entra a HTTPS://otro.sitio')).toContain('enlaces')
    expect(validateQuoteEmail('a@b.com', 'www.otro.sitio')).toContain('enlaces')
  })
})

describe('parseQuoteEmailPayload', () => {
  it('lee lo que guarda order_quote_send_email', () => {
    expect(parseQuoteEmailPayload(row)).toEqual({
      name: 'SO-0007',
      token: TOKEN,
      validUntil: '2027-01-15',
      customer: 'Ana <b>',
      message: 'Hola\nSaludos & gracias',
      amount: 1160.5,
      currency: 'MXN'
    })
  })

  it('sin un token válido no hay correo que mandar', () => {
    expect(parseQuoteEmailPayload(null)).toBeNull()
    expect(parseQuoteEmailPayload({ ...row, quote: { ...row.quote, token: '../admin' } })).toBeNull()
  })
})

describe('buildQuoteCustomerEmail', () => {
  const payload = parseQuoteEmailPayload(row)!
  const build = (extra: Partial<Parameters<typeof buildQuoteCustomerEmail>[0]> = {}) =>
    buildQuoteCustomerEmail({ payload, companyName: 'Acme & Co', primaryColor: '#112233', baseUrl: 'https://flowbit.test/', ...extra })

  it('enlaza a la cotización pública, con total y vigencia', () => {
    const email = build()
    expect(email.subject).toBe('Cotización SO-0007 de Acme & Co')
    for (const body of [email.html, email.text]) {
      expect(body).toContain(`https://flowbit.test/q/${TOKEN}`)
      expect(body).toContain('1,160.50')
      expect(body).toContain('15 de enero de 2027')
    }
    expect(email.html).toContain('#112233')
  })

  it('no lleva nada interno: ni panel, ni Bit, ni quién lo envió', () => {
    const email = build()
    for (const body of [email.html, email.text]) {
      expect(body).not.toMatch(/\/admin|Bit\b|Vendedor/)
    }
  })

  it('escapa lo que escribe el equipo y respeta los saltos de línea', () => {
    const { html, text } = build()
    expect(html).toContain('Hola, Ana &lt;b&gt;:')
    expect(html).toContain('Hola<br>Saludos &amp; gracias')
    expect(html).toContain('Acme &amp; Co')
    expect(text).toContain('Hola\nSaludos & gracias')
  })

  it('usa el mensaje sugerido y omite la vigencia cuando faltan', () => {
    const { html, text } = build({ payload: { ...payload, message: null, validUntil: null, customer: null } })
    expect(text).toContain(DEFAULT_QUOTE_EMAIL_MESSAGE)
    expect(text).toContain('Hola:')
    expect(html).not.toContain('Vigente hasta')
  })

  it('solo muestra logos https y colores válidos', () => {
    expect(build({ logoUrl: 'https://cdn.test/logo.png' }).html).toContain('src="https://cdn.test/logo.png"')
    expect(build({ logoUrl: 'data:image/png;base64,AAAA' }).html).not.toContain('<img')
    expect(build({ logoUrl: 'https://x.test/a.png" onerror="x' }).html).not.toContain('" onerror="')
    expect(build({ primaryColor: 'red;}' }).html).not.toContain('red;}')
  })

  it('el asunto no admite saltos de línea', () => {
    expect(build({ companyName: 'Acme\r\nBcc: x@y.com' }).subject).not.toMatch(/[\r\n]/)
  })
})

describe('evento de la cola', () => {
  it('existe en la migración y tiene etiqueta, pero no es un aviso que se active', () => {
    const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261225120000_email_quote_to_customer.sql'), 'utf8')
    expect(sql).toContain(`'${QUOTE_CUSTOMER_EMAIL_EVENT}', 'test'`)
    expect(NOTIFICATION_EVENT_LABELS[QUOTE_CUSTOMER_EMAIL_EVENT]).toBeTruthy()
    expect(NOTIFICATION_EVENT_KEYS as string[]).not.toContain(QUOTE_CUSTOMER_EMAIL_EVENT)
  })
})
