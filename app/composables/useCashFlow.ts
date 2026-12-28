import { fetchAllRows } from '~/utils/pagination'
import {
  PAYROLL_PENDING_STATUSES,
  expenseToCashFlowItem,
  orderToCashFlowItem,
  payrollToCashFlowItem,
  type CashFlowItem
} from '~/utils/cashFlow'

export interface CashFlowSources {
  items: CashFlowItem[]
  /** Fuentes que no se pudieron leer (la proyección sigue con las demás). */
  warnings: string[]
}

const partnerName = (partner: { name: string | null; display_name: string | null } | null): string | null =>
  partner?.display_name?.trim() || partner?.name?.trim() || null

/**
 * Flujo de efectivo proyectado (TRY-125). Lee lo que ya existe, sin tablas
 * nuevas: órdenes confirmadas con saldo, gastos aprobados sin pagar y nóminas
 * calculadas o aprobadas sin pagar. El armado de semanas es puro
 * (`buildCashFlowForecast`, app/utils/cashFlow.ts). Ver docs/expenses.md.
 */
export const useCashFlow = () => {
  const supabase = useSupabase()

  /** Órdenes confirmadas (venta y compra), activas y no pagadas. */
  const getOpenOrders = async (companyId: string, companyCurrency: string): Promise<CashFlowItem[] | null> => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('order')
        .select('id, name, order_type, amount_total, amount_paid, amount_refunded, currency, exchange_rate, payment_due_date, confirmation_date, order_date, payment_status, partner:partner!order_partner_id_fkey(name, display_name)')
        .eq('company_id', companyId)
        .eq('active', true)
        .eq('order_state', 'posted')
        .or('payment_status.is.null,payment_status.not.in.(paid,condoned)')
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching open orders for cash flow:', error); return null }
    const items: CashFlowItem[] = []
    for (const row of data) {
      const mapped = orderToCashFlowItem({ ...row, partner_name: partnerName(row.partner) }, companyCurrency)
      if (mapped) items.push(mapped)
    }
    return items
  }

  /** Gastos aprobados que todavía no se pagan. */
  const getApprovedExpenses = async (companyId: string): Promise<CashFlowItem[] | null> => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('expense')
        .select('id, description, expense_date, amount, tax_amount, status, partner:partner_id(name, display_name)')
        .eq('company_id', companyId)
        .eq('active', true)
        .eq('status', 'approved')
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching approved expenses for cash flow:', error); return null }
    const items: CashFlowItem[] = []
    for (const row of data) {
      const mapped = expenseToCashFlowItem({ ...row, partner_name: partnerName(row.partner) })
      if (mapped) items.push(mapped)
    }
    return items
  }

  /** Nóminas calculadas o aprobadas sin pagar (RLS: solo owner/admin las leen). */
  const getPendingPayroll = async (companyId: string): Promise<CashFlowItem[] | null> => {
    const { data, error } = await supabase
      .from('payroll_period')
      .select('id, name, status, payment_date, end_date, total_net')
      .eq('company_id', companyId)
      .eq('active', true)
      .in('status', [...PAYROLL_PENDING_STATUSES])
      .order('end_date', { ascending: true })
      .limit(500)
    if (error) { console.error('Error fetching pending payroll for cash flow:', error); return null }
    const items: CashFlowItem[] = []
    for (const row of data ?? []) {
      const mapped = payrollToCashFlowItem(row)
      if (mapped) items.push(mapped)
    }
    return items
  }

  /** Todas las partidas esperadas. Si una fuente falla, avisa y sigue con las demás. */
  const getSources = async (companyId: string, companyCurrency: string): Promise<CashFlowSources> => {
    if (!companyId) return { items: [], warnings: [] }
    const [orders, expenses, payroll] = await Promise.all([
      getOpenOrders(companyId, companyCurrency),
      getApprovedExpenses(companyId),
      getPendingPayroll(companyId)
    ])
    const warnings: string[] = []
    if (!orders) warnings.push('No se pudieron leer las órdenes por cobrar y por pagar.')
    if (!expenses) warnings.push('No se pudieron leer los gastos aprobados.')
    if (!payroll) warnings.push('No se pudieron leer las nóminas pendientes de pago.')
    return { items: [...(orders ?? []), ...(expenses ?? []), ...(payroll ?? [])], warnings }
  }

  return { getSources }
}
