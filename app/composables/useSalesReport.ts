import type { RevenueLedgerView, SalesKpis } from '~/types/sales.types'
import { addDaysToDateKey } from '~/utils/dates'
import type { SellerSalesRow } from '~/utils/salesBySeller'
import { toRevenueLedgerViews } from '~/utils/salesRows'

/**
 * Reportes de ventas en base de caja: el ingreso es lo cobrado, en la fecha
 * del cobro (decisión de negocio). Todo se calcula en la base de datos.
 */
export const useSalesReport = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  /** KPIs del periodo [from, to] (fechas `YYYY-MM-DD`, ambas incluidas). */
  const getSalesKpis = async (companyId: string, from: string, to: string): Promise<SalesKpis | null> => {
    if (!companyId) return null
    lastError.value = null

    const { data, error } = await supabase.rpc(
      'get_sales_kpis',
      { p_company_id: companyId, p_from: from, p_to: to }
    )

    if (error) {
      console.error('Error fetching sales KPIs:', error)
      lastError.value = error.code === '42883'
        ? 'La base de datos aún no tiene los reportes de ventas. Aplica las migraciones pendientes con «npm run db:push».'
        : (error.message?.trim() || 'No se pudo calcular el reporte.')
      return null
    }

    return data as unknown as SalesKpis
  }

  /**
   * Cobrado por vendedor en el periodo. Owner/admin ve a todos; un miembro, solo lo suyo (lo impone la base).
   * `null` si no se pudo calcular.
   */
  const getSalesBySeller = async (companyId: string, from: string, to: string): Promise<SellerSalesRow[] | null> => {
    if (!companyId) return []
    const { data, error } = await supabase.rpc('get_sales_by_seller', { p_company_id: companyId, p_from: from, p_to: to })
    if (error) { console.error('Error fetching sales by seller:', error); return null }
    return data ?? []
  }

  /**
   * Asientos del libro de ingresos del periodo.
   * - `sellerId` los limita a las ventas de una persona; `null`, a las que no tienen vendedor.
   * - `sameCutoffAsKpis` termina el periodo donde lo termina `get_sales_kpis` (medianoche UTC), para que las
   *   sumas cuadren. Sin él termina a la medianoche local, que es lo que grafica el dashboard (TRY-69).
   */
  const getRevenueLedger = async (
    companyId: string,
    from: string,
    to: string,
    options: { sellerId?: string | null; sameCutoffAsKpis?: boolean } = {}
  ): Promise<RevenueLedgerView[]> => {
    if (!companyId) return []

    const { sellerId, sameCutoffAsKpis = false } = options
    const nextDay = `${addDaysToDateKey(to, 1)}T00:00:00`
    const toExclusive = sameCutoffAsKpis ? nextDay : new Date(nextDay).toISOString()

    // Por bloques: sin esto la exportación contable se cortaba en 1000 asientos.
    // La vista no tiene id; el desempate usa las columnas que identifican el asiento.
    const { data, error } = await fetchAllRows((rangeFrom, rangeTo) => {
      let query = supabase
        .from('v_revenue_ledger')
        .select('*')
        .eq('company_id', companyId)
        .gte('occurred_at', `${from}T00:00:00`)
        .lt('occurred_at', toExclusive)
      if (sellerId !== undefined) {
        query = query.eq('order_type', 'sale')
        query = sellerId === null ? query.is('salesperson_partner_id', null) : query.eq('salesperson_partner_id', sellerId)
      }
      return query
        .order('occurred_at', { ascending: true })
        .order('source', { ascending: true })
        .order('kind', { ascending: true })
        .order('document_id', { ascending: true })
        .order('product_id', { ascending: true })
        .range(rangeFrom, rangeTo)
    })

    if (error) {
      console.error('Error fetching revenue ledger:', error)
      return []
    }

    return toRevenueLedgerViews(data)
  }

  return { lastError, getSalesKpis, getSalesBySeller, getRevenueLedger }
}
