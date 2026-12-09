import type { Tables } from './database.types'
import type { StockCountStatus } from '../app/utils/stockCount'

/**
 * Alias de dominio del conteo físico de inventario (TRY-42) sobre los tipos
 * generados (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia `stock_count` o `stock_count_line`, corre `npm run db:types`
 * y TypeScript marcará los usos que haya que ajustar.
 *
 * Solo se estrecha `stock_count.status`, que la base guarda como `text` con un
 * CHECK. Las filas se normalizan al leerlas con `toStockCountRow()`
 * (`app/utils/stockCountRows.ts`). El resto describe el JSON que devuelve
 * `apply_stock_count` (`Returns: Json` en los tipos generados).
 */

/** Fila de `stock_count` ya normalizada: `status` es siempre un estado conocido. */
export type StockCountRow = Omit<Tables<'stock_count'>, 'status'> & { status: StockCountStatus }

export type StockCountLineRow = Tables<'stock_count_line'>

/** Resultado de `apply_stock_count` (lo valida `parseApplyStockCountResult()`). */
export interface ApplyStockCountResult {
  status: 'applied'
  reference: string
  adjusted_lines: number
  skipped_lines: number
  clamped_lines: number
  adjustment_value: number
}
