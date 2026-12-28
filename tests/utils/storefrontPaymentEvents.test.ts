import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  PAYMENT_EVENT_RESULTS,
  PAYMENT_EVENT_RESULT_LABELS,
  STATUS_CHECK_EVENT_TYPE,
  UNVERIFIED_EVENT_TYPE,
  paymentEventFromMarkPaid,
  paymentEventReasonLabel,
  paymentEventTypeLabel,
  toStorefrontPaymentEventRow,
  webhookHealth
} from '../../app/utils/storefrontPaymentEvents'

const NOW = new Date('2026-12-17T18:00:00Z')
const daysAgo = (days: number): string => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString()

describe('paymentEventFromMarkPaid', () => {
  it('registra el pago aplicado o ya existente', () => {
    expect(paymentEventFromMarkPaid({ status: 'ok', already_paid: false })).toEqual({ result: 'applied', reason: null })
    expect(paymentEventFromMarkPaid({ status: 'ok', already_paid: true })).toEqual({ result: 'already_paid', reason: null })
  })

  it('ignora una orden de otra empresa o inexistente', () => {
    expect(paymentEventFromMarkPaid({ status: 'not_found' })).toEqual({ result: 'ignored', reason: 'order_not_in_store' })
  })

  it('marca error con el código del RPC o por falta de respuesta', () => {
    expect(paymentEventFromMarkPaid({ status: 'error', code: 'currency_mismatch' }))
      .toEqual({ result: 'error', reason: 'currency_mismatch' })
    expect(paymentEventFromMarkPaid(null)).toEqual({ result: 'error', reason: 'rpc_unavailable' })
    expect(paymentEventFromMarkPaid(undefined)).toEqual({ result: 'error', reason: 'rpc_unavailable' })
  })
})

describe('webhookHealth', () => {
  const base = { stripeEnabled: true, webhookSecretSet: true, now: NOW }

  it('no muestra nada con Stripe apagado', () => {
    expect(webhookHealth({ ...base, stripeEnabled: false, lastWebhookEvent: null })).toBe('off')
  })

  it('avisa si falta el signing secret', () => {
    expect(webhookHealth({ ...base, webhookSecretSet: false, lastWebhookEvent: null })).toBe('not_configured')
  })

  it('avisa «sin eventos» si nunca llegó uno o el último tiene más de 7 días', () => {
    expect(webhookHealth({ ...base, lastWebhookEvent: null })).toBe('stale')
    expect(webhookHealth({ ...base, lastWebhookEvent: { created_at: daysAgo(8), result: 'applied' } })).toBe('stale')
    expect(webhookHealth({ ...base, lastWebhookEvent: { created_at: null, result: 'applied' } })).toBe('stale')
  })

  it('está bien con un evento reciente y avisa si el último falló', () => {
    expect(webhookHealth({ ...base, lastWebhookEvent: { created_at: daysAgo(6.9), result: 'applied' } })).toBe('ok')
    expect(webhookHealth({ ...base, lastWebhookEvent: { created_at: daysAgo(1), result: 'ignored' } })).toBe('ok')
    expect(webhookHealth({ ...base, lastWebhookEvent: { created_at: daysAgo(1), result: 'error' } })).toBe('failing')
  })

  it('respeta un plazo distinto', () => {
    expect(webhookHealth({ ...base, staleDays: 1, lastWebhookEvent: { created_at: daysAgo(2), result: 'applied' } })).toBe('stale')
  })
})

describe('etiquetas', () => {
  it('cada resultado tiene etiqueta en español', () => {
    for (const result of PAYMENT_EVENT_RESULTS) expect(PAYMENT_EVENT_RESULT_LABELS[result]).toBeTruthy()
  })

  it('traduce motivos y tipos conocidos y deja pasar los desconocidos', () => {
    expect(paymentEventReasonLabel('invalid_signature')).toMatch(/signing secret/)
    expect(paymentEventReasonLabel('algo_nuevo')).toBe('algo_nuevo')
    expect(paymentEventReasonLabel(null)).toBe('')
    expect(paymentEventTypeLabel('checkout.session.completed')).toBe('Pago completado')
    expect(paymentEventTypeLabel(STATUS_CHECK_EVENT_TYPE)).toBe('Verificación al regresar')
    expect(paymentEventTypeLabel(UNVERIFIED_EVENT_TYPE)).toBe('Evento sin verificar')
    expect(paymentEventTypeLabel('charge.refunded')).toBe('charge.refunded')
  })
})

describe('toStorefrontPaymentEventRow', () => {
  const row: Tables<'storefront_payment_event'> = {
    id: '00000000-0000-0000-0000-000000000001',
    company_id: '00000000-0000-0000-0000-000000000002',
    source: 'webhook',
    event_type: 'checkout.session.completed',
    stripe_event_id: 'evt_1',
    session_id: 'cs_test_1',
    order_id: null,
    order_ref: null,
    amount: 199.99,
    currency: 'MXN',
    result: 'applied',
    reason: null,
    active: true,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    created_by: null,
    updated_by: null
  }

  it('conserva resultados y orígenes válidos', () => {
    expect(toStorefrontPaymentEventRow(row)).toMatchObject({ result: 'applied', source: 'webhook' })
    expect(toStorefrontPaymentEventRow({ ...row, source: 'status' }).source).toBe('status')
  })

  it('estrecha valores desconocidos', () => {
    expect(toStorefrontPaymentEventRow({ ...row, result: 'raro', source: 'otro' }))
      .toMatchObject({ result: 'error', source: 'webhook' })
  })
})
