import type { Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Alias de dominio del módulo de Gastos sobre los tipos generados
 * (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia `expense` o `expense_category`, corre `npm run db:types` y
 * TypeScript marcará los usos que haya que ajustar.
 *
 * Solo se estrecha `expense.status`, que la base guarda como `text` con un
 * CHECK. Las filas se normalizan al leerlas con `toExpenseRow()`
 * (`app/utils/expenseRows.ts`).
 *
 * Solo tipos: las constantes viven en `app/utils/expenses.ts`.
 */

/** Estado del gasto. La base guarda `expense.status` como `text` (CHECK draft/approved/paid/cancelled). */
export type ExpenseStatus = 'draft' | 'approved' | 'paid' | 'cancelled'

// ─── expense_category ───────────────────────────────────────────────────────

export type ExpenseCategoryRow = Tables<'expense_category'>
export type ExpenseCategoryInsert = TablesInsert<'expense_category'>
export type ExpenseCategoryUpdate = TablesUpdate<'expense_category'>

// ─── expense ────────────────────────────────────────────────────────────────

/** Fila de `expense` ya normalizada: `status` es siempre un estado conocido. */
export type ExpenseRow = Omit<Tables<'expense'>, 'status'> & { status: ExpenseStatus }

export type ExpenseInsert = Omit<TablesInsert<'expense'>, 'status'> & { status?: ExpenseStatus }
export type ExpenseUpdate = Omit<TablesUpdate<'expense'>, 'status'> & { status?: ExpenseStatus }
