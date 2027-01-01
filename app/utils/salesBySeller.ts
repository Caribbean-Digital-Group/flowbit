/** Ventas por vendedor en el reporte de ventas (TRY-162). Lógica pura. */
import type { RevenueLedgerView } from '../../types/sales.types'

/** Cobrado de una persona en el periodo. `partner_id` nulo = ventas sin vendedor (tienda en línea). */
export interface SellerSalesRow {
  partner_id: string | null
  partner_name: string | null
  net_collected: number
  net_revenue: number
  orders: number
}

export const NO_SELLER_LABEL = 'Sin vendedor'

/**
 * Vendedor de un asiento para el CSV. Un miembro solo recibe su propio nombre: lo demás se marca como de
 * otra persona, sin decir cuál. Las compras no llevan vendedor.
 */
export const ledgerSellerLabel = (
  row: Pick<RevenueLedgerView, 'salesperson_partner_id' | 'order_type'>,
  names: ReadonlyMap<string, string>
): string => {
  if (row.order_type !== 'sale') return ''
  if (!row.salesperson_partner_id) return NO_SELLER_LABEL
  return names.get(row.salesperson_partner_id) ?? 'Otra persona'
}

export interface SellerOrderRow {
  order_id: string
  order_name: string
  /** Fecha del último cobro o reembolso del periodo. */
  last_at: string
  net_collected: number
  net_revenue: number
}

const roundCents = (value: number): number => Math.round(value * 100) / 100

/** Cobros y reembolsos agrupados por orden, del mayor al menor. Suma lo mismo que el renglón del vendedor. */
export const groupCollectionsByOrder = (
  rows: readonly Pick<RevenueLedgerView, 'kind' | 'order_id' | 'order_name' | 'occurred_at' | 'amount' | 'amount_net'>[]
): SellerOrderRow[] => {
  const byOrder = new Map<string, SellerOrderRow>()
  for (const row of rows) {
    if (row.kind !== 'collection' && row.kind !== 'reimbursement') continue
    const current = byOrder.get(row.order_id)
    byOrder.set(row.order_id, {
      order_id: row.order_id,
      order_name: row.order_name ?? 'Orden',
      last_at: current && current.last_at > row.occurred_at ? current.last_at : row.occurred_at,
      net_collected: roundCents((current?.net_collected ?? 0) + row.amount),
      net_revenue: roundCents((current?.net_revenue ?? 0) + row.amount_net)
    })
  }
  return [...byOrder.values()].sort((a, b) => b.net_collected - a.net_collected || a.order_name.localeCompare(b.order_name))
}
