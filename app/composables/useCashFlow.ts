import { fetchAllRows } from '~/utils/pagination'
import { localDateKey } from '~/utils/dates'
import { toServiceContractRow } from '~/utils/serviceContract'
import {
  MAX_FORECAST_WEEKS,
  PAYROLL_PENDING_STATUSES,
  expenseToCashFlowItem,
  isServiceForecastable,
  orderToCashFlowItem,
  payrollToCashFlowItem,
  serviceDraftToCashFlowItem,
  serviceToCashFlowItems,
  shiftDateKey,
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
 * calculadas o aprobadas sin pagar. Los cargos de servicios activos (TRY-174) entran
 * como estimado. El armado de semanas es puro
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

  /**
   * Cargos de servicios activos: los periodos que faltan por generar y los ya generados
   * cuya orden sigue en borrador. Los de una orden confirmada ya vienen en `getOpenOrders`.
   */
  const getServiceCharges = async (
    companyId: string,
    companyCurrency: string
  ): Promise<{ items: CashFlowItem[]; skipped: string[] } | null> => {
    const contracts = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract')
        .select('*, partner:partner!service_contract_partner_id_fkey(name, display_name), lines:service_contract_line(quantity, unit_price, tax_rate, is_base_rate, active, valid_from, valid_to)')
        .eq('company_id', companyId)
        .eq('active', true)
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (contracts.error) { console.error('Error fetching services for cash flow:', contracts.error); return null }
    if (!contracts.data.length) return { items: [], skipped: [] }

    const charges = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract_charge')
        .select('id, service_contract_id, period_start, order:order_id(id, name, order_type, order_state, active, amount_total, amount_paid, amount_refunded, currency, exchange_rate, payment_due_date, confirmation_date, order_date, payment_status)')
        .eq('company_id', companyId)
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (charges.error) { console.error('Error fetching service charges for cash flow:', charges.error); return null }

    const until = shiftDateKey(localDateKey(), MAX_FORECAST_WEEKS * 7)
    const items: CashFlowItem[] = []
    const skipped: string[] = []
    const chargesByContract = new Map<string, typeof charges.data>()
    for (const charge of charges.data) {
      const list = chargesByContract.get(charge.service_contract_id)
      if (list) list.push(charge)
      else chargesByContract.set(charge.service_contract_id, [charge])
    }
    for (const row of contracts.data) {
      const contract = toServiceContractRow(row)
      if (!isServiceForecastable(contract, companyCurrency)) { skipped.push(contract.contract_number); continue }
      const partner_name = partnerName(contract.partner)
      const own = chargesByContract.get(contract.id) ?? []
      for (const { order } of own) {
        if (!order?.active || order.order_state !== 'draft') continue
        const mapped = serviceDraftToCashFlowItem({ ...order, partner_name }, companyCurrency)
        if (mapped) items.push(mapped)
      }
      items.push(...serviceToCashFlowItems({ ...contract, partner_name, charged_periods: own.map(c => c.period_start) }, until))
    }
    return { items, skipped }
  }

  /** Todas las partidas esperadas. Si una fuente falla, avisa y sigue con las demás. */
  const getSources = async (companyId: string, companyCurrency: string): Promise<CashFlowSources> => {
    if (!companyId) return { items: [], warnings: [] }
    const [orders, expenses, payroll, services] = await Promise.all([
      getOpenOrders(companyId, companyCurrency),
      getApprovedExpenses(companyId),
      getPendingPayroll(companyId),
      getServiceCharges(companyId, companyCurrency)
    ])
    const warnings: string[] = []
    if (!orders) warnings.push('No se pudieron leer las órdenes por cobrar y por pagar.')
    if (!expenses) warnings.push('No se pudieron leer los gastos aprobados.')
    if (!payroll) warnings.push('No se pudieron leer las nóminas pendientes de pago.')
    if (!services) warnings.push('No se pudieron leer los servicios activos.')
    else if (services.skipped.length) {
      warnings.push(`No se estiman los servicios en otra moneda, porque no tienen tipo de cambio: ${services.skipped.join(', ')}.`)
    }
    return { items: [...(orders ?? []), ...(expenses ?? []), ...(payroll ?? []), ...(services?.items ?? [])], warnings }
  }

  return { getSources }
}
