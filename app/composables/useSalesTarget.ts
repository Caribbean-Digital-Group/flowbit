import type { SupabaseClient } from '@supabase/supabase-js'
import type { SalesTargetDatabase, SalesTargetProgressRow } from '~/types/sales-target.types'

export interface SalesTargetEntry {
  /** `null` = meta de toda la empresa. */
  partnerId: string | null
  amount: number
}

/**
 * Metas de venta mensuales (TRY-126). Solo owner/admin escribe; cada miembro ve la de la empresa y la suya (RLS).
 * El cast del cliente es temporal hasta regenerar database.types.ts.
 */
export const useSalesTarget = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<SalesTargetDatabase>

  /** `true` si la migración de metas aún no está aplicada. */
  const isUnavailable = ref(false)

  /** Meta y vendido del mes, con la empresa (`partner_id` nulo) incluida; `null` si no se pudo leer. */
  const getMonthProgress = async (companyId: string, year: number, month: number): Promise<SalesTargetProgressRow[] | null> => {
    const { data, error } = await supabase.rpc('get_sales_target_progress', {
      p_company_id: companyId,
      p_year: year,
      p_month: month
    })
    // 42883 función inexistente · PGRST202 función fuera del caché de PostgREST
    isUnavailable.value = error?.code === '42883' || error?.code === 'PGRST202'
    if (error) {
      if (!isUnavailable.value) console.error('Error fetching sales target progress:', error)
      return null
    }
    return data.map(row => ({ ...row, target: Number(row.target) || 0, sold: Number(row.sold) || 0 }))
  }

  /** Guarda las metas de un mes. Un monto de 0 equivale a «sin meta». */
  const saveMonth = async (companyId: string, year: number, month: number, entries: SalesTargetEntry[]): Promise<boolean> => {
    if (entries.length === 0) return true
    const user = await useSupabaseUser()
    const { error } = await supabase
      .from('sales_target')
      .upsert(entries.map(entry => ({
        company_id: companyId,
        partner_id: entry.partnerId,
        year,
        month,
        amount: entry.amount,
        active: true,
        updated_by: user?.id ?? null
      })), { onConflict: 'company_id,partner_id,year,month' })

    if (error) { console.error('Error saving sales targets:', error); return false }
    return true
  }

  return { isUnavailable, getMonthProgress, saveMonth }
}
