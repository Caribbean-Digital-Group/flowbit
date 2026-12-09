import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ExpenseBudgetDatabase,
  ExpenseBudgetRow,
  ExpenseBudgetStatusRow
} from '~/types/expense-budget.types'

export interface ExpenseBudgetEntry {
  categoryId: string
  year: number
  month: number
  amount: number
}

/**
 * Presupuestos mensuales por categoría de gasto (TRY-92).
 * Cualquier miembro lee; solo owner/admin escribe (RLS).
 * El cast del cliente es temporal hasta regenerar database.types.ts.
 */
export const useExpenseBudget = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<ExpenseBudgetDatabase>

  /** `true` si la migración de presupuestos aún no está aplicada. */
  const isUnavailable = ref(false)
  const lastError = ref<string | null>(null)

  // 42P01 tabla inexistente · PGRST205 tabla fuera del caché · 42883/PGRST202 función inexistente
  const isMissingSchema = (code: string | undefined): boolean =>
    code === '42P01' || code === 'PGRST205' || code === '42883' || code === 'PGRST202'

  const handleError = (context: string, error: { code?: string; message: string }): void => {
    isUnavailable.value = isMissingSchema(error.code)
    lastError.value = error.message
    if (!isUnavailable.value) console.error(`Error ${context}:`, error)
  }

  /** Presupuestos de los años indicados (para la cuadrícula y el estado de resultados). */
  const getByYears = async (companyId: string, years: number[]): Promise<ExpenseBudgetRow[]> => {
    if (!companyId || years.length === 0) return []
    lastError.value = null

    const { data, error } = await fetchAllRows((from, to) => supabase
      .from('expense_budget')
      .select('*')
      .eq('company_id', companyId)
      .eq('active', true)
      .in('year', years)
      .order('id', { ascending: true })
      .range(from, to))

    if (error) { handleError('fetching expense budgets', error); return [] }
    isUnavailable.value = false
    return data
  }

  /**
   * Guarda varias celdas de una vez (upsert sobre empresa + categoría + año + mes).
   * Un monto de 0 equivale a «sin presupuesto».
   */
  const saveMany = async (companyId: string, entries: ExpenseBudgetEntry[]): Promise<boolean> => {
    if (!companyId || entries.length === 0) return true
    lastError.value = null
    const user = await useSupabaseUser()

    const rows = entries.map(e => ({
      company_id: companyId,
      category_id: e.categoryId,
      year: e.year,
      month: e.month,
      amount: Math.max(0, Number(e.amount) || 0),
      active: true,
      created_by: user?.id ?? null,
      updated_by: user?.id ?? null
    }))

    const { error } = await supabase
      .from('expense_budget')
      .upsert(rows, { onConflict: 'company_id,category_id,year,month' })

    if (error) { handleError('saving expense budgets', error); return false }
    return true
  }

  /** Presupuesto vs. ejercido de un mes (solo categorías con presupuesto). */
  const getMonthStatus = async (
    companyId: string,
    year: number,
    month: number
  ): Promise<ExpenseBudgetStatusRow[]> => {
    if (!companyId) return []
    const { data, error } = await supabase.rpc('get_expense_budget_status', {
      p_company_id: companyId,
      p_year: year,
      p_month: month
    })
    if (error) { handleError('fetching expense budget status', error); return [] }
    return (data ?? []).map(row => ({
      ...row,
      budget: Number(row.budget) || 0,
      spent: Number(row.spent) || 0
    }))
  }

  return { isUnavailable, lastError, getByYears, saveMany, getMonthStatus }
}
