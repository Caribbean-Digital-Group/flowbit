/**
 * Normalización de las filas del conteo físico leídas de Supabase (TRY-105).
 *
 * `stock_count.status` es `text` en la base (con un CHECK) y los tipos
 * generados lo exponen como `string`; `apply_stock_count` devuelve `Json`. Aquí
 * se validan al leer para que las pantallas trabajen con tipos conocidos.
 *
 * Vive aparte de `app/utils/stockCount.ts` para no mezclar el cálculo de
 * diferencias con la lectura de filas.
 */

import type { Json, Tables } from '../../types/database.types'
import type { ApplyStockCountResult, StockCountRow } from '../../types/stockCount.types'
import type { StockCountStatus } from './stockCount'

const STATUSES: StockCountStatus[] = ['in_progress', 'applied', 'cancelled']

/**
 * Estado que se usa si la base devuelve un valor desconocido. El CHECK lo
 * impide hoy; si una migración futura agrega un estado antes de actualizar el
 * cliente, el conteo se muestra como cancelado: queda de solo lectura y la
 * pantalla no ofrece aplicar un ajuste que no entiende.
 */
export const STOCK_COUNT_STATUS_FALLBACK: StockCountStatus = 'cancelled'

export const toStockCountStatus = (value: string | null | undefined): StockCountStatus =>
  STATUSES.includes(value as StockCountStatus) ? value as StockCountStatus : STOCK_COUNT_STATUS_FALLBACK

export const toStockCountRow = (row: Tables<'stock_count'>): StockCountRow => ({
  ...row,
  status: toStockCountStatus(row.status)
})

const toNumber = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(n) ? n : null
}

/** Lee el JSON de `apply_stock_count`. `null` si no tiene la forma esperada. */
export const parseApplyStockCountResult = (value: Json | null): ApplyStockCountResult | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.status !== 'applied' || typeof value.reference !== 'string') return null
  const adjusted = toNumber(value.adjusted_lines)
  const skipped = toNumber(value.skipped_lines)
  const clamped = toNumber(value.clamped_lines)
  const amount = toNumber(value.adjustment_value)
  if (adjusted === null || skipped === null || clamped === null || amount === null) return null
  return {
    status: 'applied',
    reference: value.reference,
    adjusted_lines: adjusted,
    skipped_lines: skipped,
    clamped_lines: clamped,
    adjustment_value: amount
  }
}
