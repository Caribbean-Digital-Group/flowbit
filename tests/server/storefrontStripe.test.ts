import { describe, expect, it } from 'vitest'
import {
  classifyMarkPaidResult,
  fromStripeAmount,
  toPaymentEventRpcArgs,
  toStripeAmount
} from '../../server/utils/storefrontStripe'

describe('classifyMarkPaidResult', () => {
  it('registra el pago cuando el RPC responde ok', () => {
    expect(classifyMarkPaidResult({ status: 'ok', payment_status: 'paid' })).toBe('paid')
    expect(classifyMarkPaidResult({ status: 'ok', already_paid: true })).toBe('paid')
  })

  it('ignora (sin reintento) una orden de otra empresa o inexistente', () => {
    // Desde TRY-71 el RPC exige la empresa: una orden ajena llega como not_found
    expect(classifyMarkPaidResult({ status: 'not_found' })).toBe('ignore')
  })

  it('pide reintento ante errores o falta de respuesta', () => {
    expect(classifyMarkPaidResult({ status: 'error', code: 'currency_mismatch' })).toBe('retry')
    expect(classifyMarkPaidResult(null)).toBe('retry')
    expect(classifyMarkPaidResult(undefined)).toBe('retry')
  })
})

describe('montos de Stripe', () => {
  it('convierte a centavos y de regreso en monedas con decimales', () => {
    expect(toStripeAmount(199.99, 'MXN')).toBe(19999)
    expect(fromStripeAmount(19999, 'mxn')).toBe(199.99)
  })

  it('no multiplica en monedas sin decimales', () => {
    expect(toStripeAmount(1500, 'JPY')).toBe(1500)
    expect(fromStripeAmount(1500, 'jpy')).toBe(1500)
  })
})

describe('toPaymentEventRpcArgs', () => {
  const companyId = '11111111-1111-4111-8111-111111111111'

  it('arma los argumentos de record_storefront_payment_event', () => {
    expect(toPaymentEventRpcArgs({
      companyId,
      source: 'webhook',
      eventType: 'checkout.session.completed',
      result: 'applied',
      stripeEventId: 'evt_1',
      sessionId: 'cs_test_1',
      orderId: '22222222-2222-4222-8222-222222222222',
      amount: 199.99,
      currency: 'mxn'
    })).toEqual({
      p_company_id: companyId,
      p_source: 'webhook',
      p_event_type: 'checkout.session.completed',
      p_result: 'applied',
      p_reason: null,
      p_stripe_event_id: 'evt_1',
      p_session_id: 'cs_test_1',
      p_order_id: '22222222-2222-4222-8222-222222222222',
      p_amount: 199.99,
      p_currency: 'MXN'
    })
  })

  it('descarta un order_id que no es UUID y montos no finitos', () => {
    const args = toPaymentEventRpcArgs({
      companyId,
      source: 'webhook',
      eventType: 'unverified',
      result: 'error',
      reason: 'invalid_signature',
      orderId: 'not-a-uuid',
      amount: Number.NaN
    })
    expect(args.p_order_id).toBeNull()
    expect(args.p_amount).toBeNull()
    expect(args.p_currency).toBeNull()
    expect(args.p_reason).toBe('invalid_signature')
  })
})
