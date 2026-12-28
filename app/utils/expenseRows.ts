/**
 * Normalización de las filas de Gastos leídas de Supabase.
 *
 * `expense.status` es `text` en la base (con un CHECK). Los tipos generados lo
 * exponen como `string`, así que se valida al leer para que las pantallas
 * trabajen siempre con un `ExpenseStatus` conocido.
 *
 * Vive aparte de `app/utils/expenses.ts` para no mezclar el armado del estado de
 * resultados con la lectura de filas.
 */

import type { Tables } from '../../types/database.types'
import type { ExpenseRow, ExpenseStatus } from '../../types/expense.types'
import { isExpenseStatus } from './expenses'

/**
 * Estado que se usa si la base devuelve un valor desconocido. El CHECK lo
 * impide hoy; si una migración futura agrega un estado antes de actualizar el
 * cliente, el gasto se muestra como borrador: no cuenta en el estado de
 * resultados y no se presenta como pagado.
 */
export const EXPENSE_STATUS_FALLBACK: ExpenseStatus = 'draft'

export const toExpenseStatus = (value: string | null | undefined): ExpenseStatus =>
  isExpenseStatus(value) ? value : EXPENSE_STATUS_FALLBACK

export const toExpenseRow = (row: Tables<'expense'>): ExpenseRow => ({
  ...row,
  status: toExpenseStatus(row.status)
})

export const toExpenseRows = (rows: Tables<'expense'>[]): ExpenseRow[] => rows.map(toExpenseRow)
