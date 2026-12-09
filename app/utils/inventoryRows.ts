/**
 * Normalización de las filas de inventario leídas de Supabase.
 *
 * Las vistas `v_product_stock` y `v_stock_moves` se generan con todas sus
 * columnas anulables (Postgres no conserva el NOT NULL en una vista). Aquí se
 * convierten a la forma que usan las pantallas: importes y cantidades siempre
 * numéricos y un semáforo de existencias conocido.
 *
 * Vive aparte de `app/utils/restock.ts` para no mezclar las sugerencias de
 * compra con la lectura de filas.
 */

import type { Tables } from '../../types/database.types'
import type {
  ProductStockView,
  StockMoveOrigin,
  StockMoveView,
  StockStatus
} from '../../types/inventory.types'

export const STOCK_STATUSES: readonly StockStatus[] = ['ok', 'low', 'out', 'negative']

export const isStockStatus = (value: unknown): value is StockStatus =>
  typeof value === 'string' && (STOCK_STATUSES as readonly string[]).includes(value)

/**
 * Semáforo con la misma regla que `v_product_stock`:
 * negativo > agotado > bajo mínimo (solo si hay mínimo) > correcto.
 */
export const deriveStockStatus = (quantity: number, stockMin: number): StockStatus => {
  if (quantity < 0) return 'negative'
  if (quantity === 0) return 'out'
  if (stockMin > 0 && quantity <= stockMin) return 'low'
  return 'ok'
}

const num = (value: number | null | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0

/**
 * Origen que se usa si un asiento llega sin origen. La columna es NOT NULL en
 * `stock_move`, así que solo ocurriría si la vista cambiara; «Movimiento manual»
 * es la etiqueta más neutral.
 */
export const STOCK_ORIGIN_FALLBACK: StockMoveOrigin = 'manual'

export const toProductStockView = (row: Tables<'v_product_stock'>): ProductStockView => {
  const stockQuantity = num(row.stock_quantity)
  const stockMin = num(row.stock_min)

  return {
    id: row.id ?? '',
    company_id: row.company_id ?? '',
    name: row.name ?? '',
    sku: row.sku,
    barcode: row.barcode,
    category_id: row.category_id,
    category_name: row.category_name,
    product_type: row.product_type,
    status: row.status,
    is_stockable: row.is_stockable,
    tracking: row.tracking,
    stock_quantity: stockQuantity,
    stock_min: stockMin,
    stock_max: row.stock_max,
    cost_price: num(row.cost_price),
    unit_cost: num(row.unit_cost),
    stock_value: num(row.stock_value),
    sale_price: num(row.sale_price),
    retail_value: num(row.retail_value),
    stock_status: isStockStatus(row.stock_status)
      ? row.stock_status
      : deriveStockStatus(stockQuantity, stockMin),
    suggested_restock: num(row.suggested_restock),
    last_move_at: row.last_move_at,
    active: row.active,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

export const toProductStockViews = (rows: Tables<'v_product_stock'>[]): ProductStockView[] =>
  rows.map(toProductStockView)

export const toStockMoveView = (row: Tables<'v_stock_moves'>): StockMoveView => {
  const signedQuantity = num(row.signed_quantity)

  return {
    id: row.id ?? '',
    company_id: row.company_id ?? '',
    product_id: row.product_id ?? '',
    warehouse_id: row.warehouse_id,
    move_type: row.move_type ?? (signedQuantity < 0 ? 'out' : 'in'),
    origin: row.origin ?? STOCK_ORIGIN_FALLBACK,
    quantity: num(row.quantity),
    signed_quantity: signedQuantity,
    unit_cost: num(row.unit_cost),
    total_cost: num(row.total_cost),
    balance_after: num(row.balance_after),
    avg_cost_after: num(row.avg_cost_after),
    picking_id: row.picking_id,
    picking_line_id: row.picking_line_id,
    order_id: row.order_id,
    lot_name: row.lot_name,
    serial_number: row.serial_number,
    reference: row.reference,
    notes: row.notes,
    occurred_at: row.occurred_at ?? row.created_at ?? '',
    created_at: row.created_at,
    created_by: row.created_by,
    product_name: row.product_name ?? '',
    product_sku: row.product_sku,
    warehouse_name: row.warehouse_name,
    warehouse_code: row.warehouse_code,
    picking_name: row.picking_name,
    picking_type: row.picking_type,
    order_name: row.order_name,
    order_type: row.order_type
  }
}

export const toStockMoveViews = (rows: Tables<'v_stock_moves'>[]): StockMoveView[] =>
  rows.map(toStockMoveView)
