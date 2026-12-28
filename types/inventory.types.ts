/**
 * Alias de dominio del módulo de inventario sobre los tipos generados
 * (`types/database.types.ts`).
 *
 * Las columnas de tablas y enums salen siempre de los tipos generados: aquí no
 * se copian. Si una migración cambia `stock_move`, `inventory_settings` o las
 * vistas, corre `npm run db:types` y TypeScript marcará los usos a ajustar.
 *
 * Las vistas (`v_product_stock`, `v_stock_moves`) se generan con todas sus
 * columnas anulables. Las pantallas trabajan con una forma ya normalizada
 * (`ProductStockView`, `StockMoveView`) que arman `toProductStockView()` y
 * `toStockMoveView()` en `app/utils/inventoryRows.ts`.
 *
 * El resto del archivo describe el JSON que devuelven los RPC (`Returns: Json`
 * en los tipos generados).
 */
import type { Enums, Tables, TablesInsert } from './database.types'

export type StockMoveType = Enums<'stock_move_type'>

export type StockMoveOrigin = Enums<'stock_move_origin'>

/** Semáforo de existencias. La vista lo calcula como `text`; se valida al leer. */
export type StockStatus = 'ok' | 'low' | 'out' | 'negative'

export type StockMoveRow = Tables<'stock_move'>

/**
 * Fila de `v_stock_moves` normalizada: el asiento con los nombres ya resueltos.
 * Los importes y saldos llegan siempre como número.
 */
export type StockMoveView = {
  id: string
  company_id: string
  product_id: string
  warehouse_id: string | null
  move_type: StockMoveType
  origin: StockMoveOrigin
  quantity: number
  signed_quantity: number
  unit_cost: number
  total_cost: number
  balance_after: number
  avg_cost_after: number
  picking_id: string | null
  picking_line_id: string | null
  order_id: string | null
  lot_name: string | null
  serial_number: string | null
  reference: string | null
  notes: string | null
  occurred_at: string
  created_at: string | null
  created_by: string | null
  product_name: string
  product_sku: string | null
  warehouse_name: string | null
  warehouse_code: string | null
  picking_name: string | null
  picking_type: Enums<'picking_type'> | null
  order_name: string | null
  order_type: Enums<'order_type'> | null
}

/** Fila de `v_product_stock` normalizada: existencias, valoración y semáforo. */
export type ProductStockView = {
  id: string
  company_id: string
  name: string
  sku: string | null
  barcode: string | null
  category_id: string | null
  category_name: string | null
  product_type: Enums<'product_type'> | null
  status: Enums<'product_status'> | null
  is_stockable: boolean | null
  tracking: Enums<'product_tracking'> | null
  stock_quantity: number
  stock_min: number
  stock_max: number | null
  cost_price: number
  unit_cost: number
  stock_value: number
  sale_price: number
  retail_value: number
  stock_status: StockStatus
  suggested_restock: number
  last_move_at: string | null
  active: boolean | null
  created_at: string | null
  updated_at: string | null
}

export type InventorySettingsRow = Tables<'inventory_settings'>

export type InventorySettingsUpdate = TablesInsert<'inventory_settings'>

// ── Formas devueltas por los RPC ────────────────────────────────────────────

export interface InventoryTotals {
  product_count: number
  units_on_hand: number
  stock_value: number
  retail_value: number
  potential_margin: number
  low_count: number
  out_count: number
  negative_count: number
  ok_count: number
  /** Productos con existencias pero sin costo capturado: distorsionan la valoración. */
  uncosted_count: number
}

export interface InventoryCategoryBreakdown {
  category_id: string | null
  category_name: string
  product_count: number
  units: number
  stock_value: number
}

export interface InventoryWarehouseBreakdown {
  warehouse_id: string | null
  warehouse_name: string
  units: number
  stock_value: number
  product_count: number
}

export interface InventoryAlert {
  id: string
  name: string
  sku: string | null
  stock_quantity: number
  stock_min: number
  suggested_restock: number
  stock_status: StockStatus
  unit_cost: number
}

export interface InventorySummary {
  status: 'ok'
  totals: InventoryTotals
  by_category: InventoryCategoryBreakdown[]
  by_warehouse: InventoryWarehouseBreakdown[]
  alerts: InventoryAlert[]
  generated_at: string
}

export interface StockCardMove {
  id: string
  occurred_at: string
  move_type: StockMoveType
  origin: StockMoveOrigin
  quantity: number
  signed_quantity: number
  unit_cost: number
  total_cost: number
  balance_after: number
  warehouse_name: string | null
  picking_id: string | null
  picking_name: string | null
  order_id: string | null
  order_name: string | null
  lot_name: string | null
  serial_number: string | null
  reference: string | null
  notes: string | null
}

export interface StockCard {
  status: 'ok' | 'not_found'
  product: ProductStockView | null
  summary: {
    total_in: number
    total_out: number
    move_count: number
    first_move_at: string | null
    last_move_at: string | null
  }
  moves: StockCardMove[]
}

export interface StockAdjustmentResult {
  status: 'ok' | 'unchanged'
  move_id?: string
  difference?: number
  stock_quantity: number
}

export interface WarehouseStockProduct {
  product_id: string
  name: string
  sku: string | null
  quantity: number
  unit_cost: number
  stock_value: number
  stock_min: number
  last_move_at: string | null
  /** Saldo del producto en toda la empresa, para comparar con el de este almacén. */
  company_total: number
}

export interface WarehouseStock {
  status: 'ok' | 'not_found'
  warehouse: { id: string; name: string; code: string | null }
  totals: { product_count: number; units: number; stock_value: number }
  products: WarehouseStockProduct[]
}

export interface RestockTaskResult {
  status: 'ok'
  pending_tasks: number
  closed_tasks: number
}
