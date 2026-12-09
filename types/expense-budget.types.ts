import type { Database } from './database.types'

/**
 * Tipos temporales de presupuestos de gasto (TRY-92).
 *
 * `types/database.types.ts` aún no incluye la migración
 * `20261205120000_create_expense_budget`. Este shim replica el shape que
 * generará Supabase para mantener TypeScript estricto sin `any`.
 *
 * Tras correr `npm run db:push && npm run db:types` pueden sustituirse por
 * `Tables<'expense_budget'>` y este archivo puede eliminarse.
 */

export type ExpenseBudgetRow = {
  id: string
  company_id: string
  category_id: string
  year: number
  month: number
  amount: number
  active: boolean | null
  created_at: string | null
  updated_at: string | null
  created_by: string | null
  updated_by: string | null
}

export type ExpenseBudgetInsert = Partial<ExpenseBudgetRow> & {
  company_id: string
  category_id: string
  year: number
  month: number
}

export type ExpenseBudgetUpdate = Partial<ExpenseBudgetRow>

/** Renglón del RPC `get_expense_budget_status`. */
export type ExpenseBudgetStatusRow = {
  category_id: string
  category_name: string
  budget: number
  spent: number
}

/** Cliente de Supabase extendido con la tabla y el RPC de presupuestos. */
export type ExpenseBudgetDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables' | 'Functions'> & {
    Tables: Database['public']['Tables'] & {
      expense_budget: {
        Row: ExpenseBudgetRow
        Insert: ExpenseBudgetInsert
        Update: ExpenseBudgetUpdate
        Relationships: []
      }
    }
    Functions: Database['public']['Functions'] & {
      get_expense_budget_status: {
        Args: { p_company_id: string; p_year: number; p_month: number }
        Returns: ExpenseBudgetStatusRow[]
      }
    }
  }
}
