/**
 * Alias de dominio del flujo comercial (entregas, libro de pagos,
 * devoluciones, existencias por almacén y reportes de ventas) sobre los tipos
 * generados (`types/database.types.ts`).
 *
 * Las columnas de tablas y vistas salen de los tipos generados: aquí no se
 * copian. Las vistas (`v_order_payments`, `v_order_refunds`,
 * `v_stock_availability`, `v_revenue_ledger`) se generan con todas sus columnas
 * anulables; las pantallas trabajan con la forma normalizada que arman los
 * `to…View` de `app/utils/salesRows.ts`.
 *
 * El resto del archivo describe el JSON que devuelven los RPC (`Returns: Json`
 * en los tipos generados).
 */
import type { Enums } from './database.types'

export type OrderType = Enums<'order_type'>

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'condoned' | 'overdue'
export type DeliveryStatus = 'pending' | 'partial' | 'delivered' | 'no_delivery'
export type PaymentSource = 'dashboard' | 'pos' | 'stripe' | 'backfill'
export type OrderChannel = 'dashboard' | 'pos' | 'storefront'

/**
 * Fila de `v_order_payments` normalizada (`toOrderPaymentView`,
 * `app/utils/salesRows.ts`): importes siempre numéricos y canal/origen
 * conocidos. La vista se genera con todas sus columnas anulables.
 */
export type OrderPaymentView = {
  id: string
  company_id: string
  order_id: string
  payment_method_id: string | null
  amount: number
  paid_at: string
  source: PaymentSource
  pos_session_id: string | null
  pos_payment_id: string | null
  stripe_payment_intent_id: string | null
  refund_id: string | null
  reference: string | null
  notes: string | null
  active: boolean
  voided_at: string | null
  void_reason: string | null
  created_at: string | null
  created_by: string | null
  order_name: string | null
  order_type: OrderType
  order_origin: OrderChannel
  partner_id: string | null
  currency: string | null
  partner_name: string | null
  payment_method_name: string | null
  refund_name: string | null
  pos_session_name: string | null
}

/** Fila de `v_order_refunds` normalizada (`toOrderRefundView`). */
export type OrderRefundView = {
  id: string
  company_id: string
  order_id: string
  name: string | null
  reason: string
  amount_untaxed: number
  amount_tax: number
  amount_total: number
  amount_reimbursed: number
  picking_id: string | null
  pos_session_id: string | null
  is_backfill: boolean
  active: boolean
  created_at: string | null
  created_by: string | null
  order_name: string | null
  order_origin: OrderChannel
  partner_id: string | null
  currency: string | null
  partner_name: string | null
  picking_name: string | null
}

/** Fila de `v_stock_availability` normalizada (`toStockAvailabilityView`). */
export type StockAvailabilityView = {
  company_id: string
  product_id: string
  warehouse_id: string
  product_name: string | null
  product_sku: string | null
  tracking: Enums<'product_tracking'> | null
  warehouse_name: string | null
  warehouse_code: string | null
  on_hand: number
  reserved: number
  available: number
  updated_at: string | null
}

export type RevenueLedgerKind =
  | 'collection'
  | 'reimbursement'
  | 'supplier_payment'
  | 'supplier_refund'
  | 'cogs'
  | 'cogs_return'

/** Fila de `v_revenue_ledger` normalizada (`toRevenueLedgerView`). */
export type RevenueLedgerView = {
  company_id: string
  occurred_at: string
  kind: RevenueLedgerKind
  order_type: OrderType
  channel: OrderChannel
  order_id: string
  order_name: string | null
  partner_id: string | null
  payment_method_id: string | null
  source: string | null
  document_id: string
  amount: number
  amount_net: number
  product_id: string | null
  quantity: number | null
  /** Vendedor de la orden. Nulo en compras y en la tienda en línea. */
  salesperson_partner_id: string | null
}

// ── Respuestas de RPC ──────────────────────────────────────────────────────

export interface PrepareDeliveryResult {
  status: 'ok' | 'in_progress' | 'nothing_pending'
  picking_id: string | null
  created: boolean
}

export interface DeliveryShortage {
  product_id: string
  product_name: string
  pending: number
  available: number
}

export interface RegisterPaymentResult {
  payment_id: string
  amount_paid: number
  payment_status: PaymentStatus
  balance: number
}

/** Alias de tipo (no interface) para que sea asignable a `Json` en `register_order_refund`. */
export type RefundLineInput = {
  order_line_id: string
  quantity: number
  restock_quantity?: number
}

export interface RegisterRefundResult {
  refund_id: string
  refund_name: string
  refund_total: number
  reimbursed: number
  picking_id: string | null
  order_id: string
  order_name: string
}

export interface SalesKpiTotals {
  collected: number
  reimbursed: number
  net_collected: number
  net_revenue: number
  tax_collected: number
  cogs: number
  purchases_paid: number
  paying_orders: number
  units_sold: number
  gross_margin: number
  margin_percent: number
  net_cash_flow: number
  average_ticket: number
  currency: string
}

export interface SalesKpiChannel {
  channel: OrderChannel
  net_collected: number
  net_revenue: number
  cogs: number
  orders: number
}

export interface SalesKpiMonth {
  month: string
  income: number
  income_net: number
  expense: number
  cogs: number
  income_count: number
  expense_count: number
}

export interface SalesKpiPaymentMethod {
  payment_method_id: string | null
  name: string
  amount: number
  count: number
}

export interface SalesKpiProduct {
  product_id: string
  name: string
  units: number
  cogs: number
  revenue: number
}

export interface SalesKpiCampaign {
  utm_source: string
  utm_campaign: string
  net_collected: number
  orders: number
}

export interface SalesKpis {
  from: string
  to: string
  totals: SalesKpiTotals
  by_channel: SalesKpiChannel[]
  monthly: SalesKpiMonth[]
  by_payment_method: SalesKpiPaymentMethod[]
  top_products: SalesKpiProduct[]
  by_campaign: SalesKpiCampaign[]
  receivables: {
    total: number
    count: number
    current: number
    d1_30: number
    d31_60: number
    d61_90: number
    d90_plus: number
  }
  payables: { total: number; count: number }
  pending_deliveries: { orders: number; units: number; value: number }
  refunds: { count: number; total: number; reimbursed: number }
  orders_confirmed: { count: number; total: number; untaxed: number }
}
