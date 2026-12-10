import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  isOrderChannel,
  toOrderPaymentView,
  toOrderRefundView,
  toRevenueLedgerViews,
  toStockAvailabilityView
} from '../../app/utils/salesRows'

const nullRow = <T extends object>(keys: (keyof T)[]): T =>
  Object.fromEntries(keys.map(k => [k, null])) as T

describe('toOrderPaymentView', () => {
  const base: Tables<'v_order_payments'> = {
    ...nullRow<Tables<'v_order_payments'>>([
      'active', 'amount', 'company_id', 'created_at', 'created_by', 'currency', 'id', 'notes',
      'order_id', 'order_name', 'order_origin', 'order_type', 'paid_at', 'partner_id', 'partner_name',
      'payment_method_id', 'payment_method_name', 'pos_payment_id', 'pos_session_id', 'pos_session_name',
      'reference', 'refund_id', 'refund_name', 'source', 'stripe_payment_intent_id', 'updated_at',
      'updated_by', 'void_reason', 'voided_at'
    ])
  }

  it('normaliza importes, canal y origen de una fila completa', () => {
    const view = toOrderPaymentView({
      ...base,
      id: 'p1',
      company_id: 'c1',
      order_id: 'o1',
      amount: 150.5,
      paid_at: '2026-12-01T10:00:00Z',
      source: 'pos',
      order_origin: 'storefront',
      order_type: 'purchase',
      active: false
    })
    expect(view).toMatchObject({
      id: 'p1',
      amount: 150.5,
      source: 'pos',
      order_origin: 'storefront',
      order_type: 'purchase',
      active: false
    })
  })

  it('usa valores seguros cuando la vista devuelve nulos o texto desconocido', () => {
    const view = toOrderPaymentView({ ...base, source: 'otro', order_origin: 'fax', created_at: '2026-12-02' })
    expect(view.amount).toBe(0)
    expect(view.source).toBe('dashboard')
    expect(view.order_origin).toBe('dashboard')
    expect(view.order_type).toBe('sale')
    expect(view.active).toBe(true)
    expect(view.paid_at).toBe('2026-12-02')
  })
})

describe('toOrderRefundView', () => {
  it('convierte importes nulos en cero', () => {
    const view = toOrderRefundView({
      ...nullRow<Tables<'v_order_refunds'>>([
        'active', 'amount_reimbursed', 'amount_tax', 'amount_total', 'amount_untaxed', 'company_id',
        'created_at', 'created_by', 'currency', 'id', 'is_backfill', 'name', 'order_id', 'order_name',
        'order_origin', 'partner_id', 'partner_name', 'picking_id', 'picking_name', 'pos_session_id',
        'reason', 'updated_at', 'updated_by'
      ]),
      amount_total: 116
    })
    expect(view.amount_total).toBe(116)
    expect(view.amount_tax).toBe(0)
    expect(view.reason).toBe('')
    expect(view.is_backfill).toBe(false)
  })
})

describe('toStockAvailabilityView', () => {
  it('mantiene existencia, reservado y disponible como número', () => {
    const view = toStockAvailabilityView({
      available: null,
      company_id: 'c1',
      on_hand: 10,
      product_id: 'pr1',
      product_name: 'Café',
      product_sku: null,
      reserved: 3,
      tracking: 'none',
      updated_at: null,
      warehouse_code: 'ALM',
      warehouse_id: 'w1',
      warehouse_name: 'Principal'
    })
    expect(view).toMatchObject({ on_hand: 10, reserved: 3, available: 0, warehouse_id: 'w1' })
  })
})

describe('toRevenueLedgerViews', () => {
  const row = (kind: string | null): Tables<'v_revenue_ledger'> => ({
    amount: 100,
    amount_net: 86.21,
    channel: 'pos',
    company_id: 'c1',
    document_id: 'd1',
    kind,
    occurred_at: '2026-12-01T00:00:00Z',
    order_id: 'o1',
    order_name: 'SO-0001',
    order_type: 'sale',
    partner_id: null,
    payment_method_id: null,
    product_id: null,
    quantity: null,
    source: 'pos'
  })

  it('descarta asientos con un tipo desconocido en lugar de adivinar su signo', () => {
    const views = toRevenueLedgerViews([row('collection'), row('misterio'), row(null), row('cogs_return')])
    expect(views.map(v => v.kind)).toEqual(['collection', 'cogs_return'])
    expect(views[0]).toMatchObject({ channel: 'pos', amount: 100, amount_net: 86.21 })
  })
})

describe('isOrderChannel', () => {
  it('reconoce solo los canales de venta', () => {
    expect(isOrderChannel('storefront')).toBe(true)
    expect(isOrderChannel('email')).toBe(false)
    expect(isOrderChannel(null)).toBe(false)
  })
})
