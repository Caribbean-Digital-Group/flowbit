/**
 * Normalización de las filas del flujo comercial leídas de Supabase.
 *
 * Las vistas `v_order_payments`, `v_order_refunds`, `v_stock_availability` y
 * `v_revenue_ledger` se generan con todas sus columnas anulables (Postgres no
 * conserva el NOT NULL en una vista) y con `text` en lugar de las uniones de
 * dominio. Aquí se convierten a la forma que usan las pantallas: importes
 * siempre numéricos y canal, origen y tipo de asiento conocidos.
 */

import type { Tables } from '../../types/database.types'
import type {
  OrderChannel,
  OrderPaymentView,
  OrderRefundView,
  OrderType,
  PaymentSource,
  RevenueLedgerKind,
  RevenueLedgerView,
  StockAvailabilityView
} from '../../types/sales.types'

export const ORDER_CHANNELS: readonly OrderChannel[] = ['dashboard', 'pos', 'storefront']
export const PAYMENT_SOURCES: readonly PaymentSource[] = ['dashboard', 'pos', 'stripe', 'backfill']
export const REVENUE_LEDGER_KINDS: readonly RevenueLedgerKind[] = [
  'collection',
  'reimbursement',
  'supplier_payment',
  'supplier_refund',
  'cogs',
  'cogs_return'
]

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value)

export const isOrderChannel = (value: unknown): value is OrderChannel => isOneOf(ORDER_CHANNELS, value)
export const isPaymentSource = (value: unknown): value is PaymentSource => isOneOf(PAYMENT_SOURCES, value)
export const isRevenueLedgerKind = (value: unknown): value is RevenueLedgerKind =>
  isOneOf(REVENUE_LEDGER_KINDS, value)

const num = (value: number | null | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0

/** Una orden sin canal conocido es del panel: es el origen por defecto de `order.origin`. */
const toChannel = (value: string | null): OrderChannel => (isOrderChannel(value) ? value : 'dashboard')

const toOrderType = (value: OrderType | null): OrderType => value ?? 'sale'

export const toOrderPaymentView = (row: Tables<'v_order_payments'>): OrderPaymentView => ({
  id: row.id ?? '',
  company_id: row.company_id ?? '',
  order_id: row.order_id ?? '',
  payment_method_id: row.payment_method_id,
  amount: num(row.amount),
  paid_at: row.paid_at ?? row.created_at ?? '',
  source: isPaymentSource(row.source) ? row.source : 'dashboard',
  pos_session_id: row.pos_session_id,
  pos_payment_id: row.pos_payment_id,
  stripe_payment_intent_id: row.stripe_payment_intent_id,
  refund_id: row.refund_id,
  reference: row.reference,
  notes: row.notes,
  active: row.active ?? true,
  voided_at: row.voided_at,
  void_reason: row.void_reason,
  created_at: row.created_at,
  created_by: row.created_by,
  order_name: row.order_name,
  order_type: toOrderType(row.order_type),
  order_origin: toChannel(row.order_origin),
  partner_id: row.partner_id,
  currency: row.currency,
  partner_name: row.partner_name,
  payment_method_name: row.payment_method_name,
  refund_name: row.refund_name,
  pos_session_name: row.pos_session_name
})

export const toOrderRefundView = (row: Tables<'v_order_refunds'>): OrderRefundView => ({
  id: row.id ?? '',
  company_id: row.company_id ?? '',
  order_id: row.order_id ?? '',
  name: row.name,
  reason: row.reason ?? '',
  amount_untaxed: num(row.amount_untaxed),
  amount_tax: num(row.amount_tax),
  amount_total: num(row.amount_total),
  amount_reimbursed: num(row.amount_reimbursed),
  picking_id: row.picking_id,
  pos_session_id: row.pos_session_id,
  is_backfill: row.is_backfill ?? false,
  active: row.active ?? true,
  created_at: row.created_at,
  created_by: row.created_by,
  order_name: row.order_name,
  order_origin: toChannel(row.order_origin),
  partner_id: row.partner_id,
  currency: row.currency,
  partner_name: row.partner_name,
  picking_name: row.picking_name
})

export const toStockAvailabilityView = (row: Tables<'v_stock_availability'>): StockAvailabilityView => ({
  company_id: row.company_id ?? '',
  product_id: row.product_id ?? '',
  warehouse_id: row.warehouse_id ?? '',
  product_name: row.product_name,
  product_sku: row.product_sku,
  tracking: row.tracking,
  warehouse_name: row.warehouse_name,
  warehouse_code: row.warehouse_code,
  on_hand: num(row.on_hand),
  reserved: num(row.reserved),
  available: num(row.available),
  updated_at: row.updated_at
})

/**
 * Asiento del libro de ingresos. Un `kind` desconocido se descarta (devuelve
 * `null`): sumarlo con un signo adivinado alteraría los reportes.
 */
export const toRevenueLedgerView = (row: Tables<'v_revenue_ledger'>): RevenueLedgerView | null => {
  if (!isRevenueLedgerKind(row.kind)) return null
  return {
    company_id: row.company_id ?? '',
    occurred_at: row.occurred_at ?? '',
    kind: row.kind,
    order_type: toOrderType(row.order_type),
    channel: toChannel(row.channel),
    order_id: row.order_id ?? '',
    order_name: row.order_name,
    partner_id: row.partner_id,
    payment_method_id: row.payment_method_id,
    source: row.source,
    document_id: row.document_id ?? '',
    amount: num(row.amount),
    amount_net: num(row.amount_net),
    product_id: row.product_id,
    quantity: row.quantity,
    salesperson_partner_id: row.salesperson_partner_id ?? null
  }
}

export const toRevenueLedgerViews = (rows: Tables<'v_revenue_ledger'>[]): RevenueLedgerView[] =>
  rows.map(toRevenueLedgerView).filter((row): row is RevenueLedgerView => row !== null)
