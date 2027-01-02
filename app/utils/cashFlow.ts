/**
 * Flujo de efectivo proyectado (TRY-125).
 *
 * Funciones puras (sin Vue ni Supabase), probadas en `tests/utils/cashFlow.test.ts`.
 * Responden «¿me alcanza el dinero las próximas semanas?» con datos que Flowbit
 * ya tiene, sin capturar nada nuevo:
 *
 *   · Entradas: saldo por cobrar de ventas confirmadas, en su fecha de vencimiento.
 *   · Salidas: saldo por pagar de compras confirmadas, gastos aprobados sin pagar
 *     y nóminas calculadas o aprobadas sin pagar (neto a pagar).
 *   · Estimado: próximos cargos de los servicios activos (TRY-174). Van aparte de las
 *     entradas porque nacen como orden en borrador y alguien debe confirmarla.
 *
 * Reglas (ver docs/expenses.md, «Flujo de efectivo proyectado»):
 *   · Saldo de una orden = amount_total − amount_refunded − amount_paid, convertido a
 *     la moneda de la empresa con `exchange_rate`. Es la misma regla que la cartera.
 *   · Vencimiento de una orden = payment_due_date, o confirmación, o fecha de la orden
 *     (`resolveDueDate`, igual que en cuentas por cobrar).
 *   · Las semanas van de lunes a domingo. La primera es la que contiene «hoy».
 *   · Lo que venció antes de hoy NO se suma a la semana actual: se muestra aparte,
 *     porque no hay fecha cierta de cobro o pago.
 *   · Lo que cae después del horizonte se resume en «Después». Los cargos de servicios no:
 *     un contrato largo sumaría años de cobros que nadie ha confirmado.
 *   · Un cargo de servicio con fecha pasada no es cartera vencida (el cliente aún no lo
 *     debe): queda en `unconfirmed`.
 */

import type { ServiceBillingPeriod } from '../../types/service.types'
import { resolveDueDate, roundCents, toCompanyCurrency } from './receivables'
import {
  serviceContractTotals,
  servicePeriodIndexFrom,
  servicePeriodStart,
  type ServiceLineAmounts
} from './serviceContract'

export type CashFlowKind = 'receivable' | 'payable' | 'expense' | 'payroll' | 'service'

export type CashFlowDirection = 'in' | 'out'

export const CASH_FLOW_KIND_LABELS: Record<CashFlowKind, string> = {
  receivable: 'Cobro de venta',
  payable: 'Pago a proveedor',
  expense: 'Gasto aprobado',
  payroll: 'Nómina',
  service: 'Cargo de servicio (estimado)'
}

export const cashFlowDirection = (kind: CashFlowKind): CashFlowDirection =>
  kind === 'receivable' || kind === 'service' ? 'in' : 'out'

/** Un estimado todavía no es un compromiso: se muestra y se suma aparte. */
export const isCashFlowEstimate = (kind: CashFlowKind): boolean => kind === 'service'

/** Un cobro o pago esperado. `amount` siempre es positivo, en moneda de la empresa. */
export interface CashFlowItem {
  id: string
  kind: CashFlowKind
  /** Folio de la orden, descripción del gasto o nombre del periodo. */
  label: string
  /** Cliente, proveedor o beneficiario, si aplica. */
  counterparty: string | null
  /** Fecha esperada `YYYY-MM-DD`. */
  date: string
  amount: number
  /** Ruta del panel donde se consulta el documento. */
  href: string
}

export interface CashFlowWeek {
  /** Lunes `YYYY-MM-DD`. */
  start: string
  /** Domingo `YYYY-MM-DD`. */
  end: string
  opening: number
  inflows: number
  outflows: number
  /** Cargos de servicios por confirmar. No están en `inflows`. */
  estimated: number
  /** Incluye `estimated` solo si la proyección los cuenta. */
  net: number
  closing: number
  items: CashFlowItem[]
}

export interface CashFlowBucket {
  inflows: number
  outflows: number
  items: CashFlowItem[]
}

export interface CashFlowForecast {
  today: string
  startingBalance: number
  weeks: CashFlowWeek[]
  /** Vencido antes de hoy y aún abierto: sin fecha cierta, no entra en las semanas. */
  overdue: CashFlowBucket
  /** Después de la última semana del horizonte. */
  later: CashFlowBucket
  /** Cargos de servicios con fecha pasada cuya orden nadie ha confirmado. */
  unconfirmed: { amount: number; items: CashFlowItem[] }
  totals: { inflows: number; outflows: number; estimated: number; net: number; closing: number }
  /** Lunes de la primera semana que cierra con saldo negativo, o `null`. */
  firstNegativeWeek: string | null
  /** Saldo de cierre más bajo del horizonte. */
  lowestClosing: number
}

export const DEFAULT_FORECAST_WEEKS = 12
export const MAX_FORECAST_WEEKS = 52

const MS_PER_DAY = 86_400_000

const toEpochDay = (value: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')
  if (!match) return null
  const [, y, m, d] = match
  return Math.floor(Date.UTC(Number(y), Number(m) - 1, Number(d)) / MS_PER_DAY)
}

const fromEpochDay = (day: number): string => new Date(day * MS_PER_DAY).toISOString().slice(0, 10)

/** Suma días a una fecha `YYYY-MM-DD` (sin depender de la zona horaria). */
export const shiftDateKey = (date: string, days: number): string => {
  const epoch = toEpochDay(date)
  return epoch === null ? date : fromEpochDay(epoch + days)
}

/** Lunes de la semana de una fecha `YYYY-MM-DD`. */
export const weekStart = (date: string): string => {
  const epoch = toEpochDay(date)
  if (epoch === null) return date
  // 1970-01-01 fue jueves: (epoch + 3) % 7 da 0 para lunes.
  const offset = ((epoch + 3) % 7 + 7) % 7
  return fromEpochDay(epoch - offset)
}

// ────────────────────────────────────────────────────────────────────────────
// Fuentes → partidas
// ────────────────────────────────────────────────────────────────────────────

export interface CashFlowOrderSource {
  id: string
  name: string | null
  order_type: 'sale' | 'purchase'
  amount_total: number | null
  amount_paid: number | null
  amount_refunded: number | null
  currency: string | null
  exchange_rate: number | null
  payment_due_date: string | null
  confirmation_date: string | null
  order_date: string | null
  payment_status: string | null
  partner_name?: string | null
}

/** Saldo abierto de una orden en moneda de la empresa (misma regla que la cartera). */
export const openOrderBalance = (order: CashFlowOrderSource, companyCurrency: string): number => {
  const raw = (Number(order.amount_total) || 0) - (Number(order.amount_refunded) || 0) - (Number(order.amount_paid) || 0)
  if (raw <= 0.005) return 0
  return toCompanyCurrency(raw, order.currency, companyCurrency, order.exchange_rate)
}

/** Orden confirmada → cobro (venta) o pago (compra) esperado. `null` si no queda saldo. */
export const orderToCashFlowItem = (order: CashFlowOrderSource, companyCurrency: string): CashFlowItem | null => {
  if (order.payment_status === 'paid' || order.payment_status === 'condoned') return null
  const amount = openOrderBalance(order, companyCurrency)
  const date = resolveDueDate(order)
  if (amount <= 0.005 || !date) return null
  return {
    id: order.id,
    kind: order.order_type === 'sale' ? 'receivable' : 'payable',
    label: order.name?.trim() || 'Orden sin folio',
    counterparty: order.partner_name?.trim() || null,
    date,
    amount,
    href: `/admin/orders/${order.id}`
  }
}

export interface CashFlowExpenseSource {
  id: string
  description: string | null
  expense_date: string
  amount: number | null
  tax_amount: number | null
  status: string
  partner_name?: string | null
}

/** Gasto aprobado y sin pagar → salida esperada en su fecha, con IVA. */
export const expenseToCashFlowItem = (expense: CashFlowExpenseSource): CashFlowItem | null => {
  if (expense.status !== 'approved') return null
  const amount = roundCents((Number(expense.amount) || 0) + (Number(expense.tax_amount) || 0))
  if (amount <= 0.005 || toEpochDay(expense.expense_date) === null) return null
  return {
    id: expense.id,
    kind: 'expense',
    label: expense.description?.trim() || 'Gasto',
    counterparty: expense.partner_name?.trim() || null,
    date: expense.expense_date.slice(0, 10),
    amount,
    href: `/admin/expenses/${expense.id}`
  }
}

export interface CashFlowPayrollSource {
  id: string
  name: string
  status: string
  payment_date: string | null
  end_date: string
  total_net: number | null
}

/** Estados de nómina que ya tienen importe y todavía no se pagan. */
export const PAYROLL_PENDING_STATUSES: readonly string[] = ['calculated', 'approved']

/** Nómina calculada o aprobada sin pagar → salida por el neto, en la fecha de pago (o fin del periodo). */
export const payrollToCashFlowItem = (period: CashFlowPayrollSource): CashFlowItem | null => {
  if (!PAYROLL_PENDING_STATUSES.includes(period.status)) return null
  const amount = roundCents(Number(period.total_net) || 0)
  const date = (period.payment_date || period.end_date || '').slice(0, 10)
  if (amount <= 0.005 || toEpochDay(date) === null) return null
  return {
    id: period.id,
    kind: 'payroll',
    label: period.name?.trim() || 'Nómina',
    counterparty: null,
    date,
    amount,
    href: `/admin/payroll/${period.id}`
  }
}

/** Servicio activo con lo que se necesita para calcular sus próximos cargos. */
export interface CashFlowServiceSource {
  id: string
  contract_number: string
  name: string
  status: string
  start_date: string
  end_date: string
  billing_period: ServiceBillingPeriod
  billing_interval: number
  next_charge_date: string | null
  payment_term_days: number
  currency: string | null
  partner_name?: string | null
  lines: readonly ServiceLineAmounts[]
  /** Inicio de los periodos que ya tienen cargo, también los cancelados: no se vuelven a generar. */
  charged_periods: readonly string[]
}

const isForeignCurrency = (currency: string | null | undefined, companyCurrency: string): boolean => {
  const from = currency?.trim().toUpperCase() || ''
  const to = companyCurrency.trim().toUpperCase()
  return !!from && !!to && from !== to
}

/** Un contrato en otra moneda no guarda tipo de cambio: no hay forma honesta de sumarlo. */
export const isServiceForecastable = (service: Pick<CashFlowServiceSource, 'currency'>, companyCurrency: string): boolean =>
  !isForeignCurrency(service.currency, companyCurrency)

/**
 * Próximos cargos de un servicio activo, del siguiente corte hasta `until` (fecha de
 * vencimiento) o el fin de la vigencia. Mismas reglas que `_service_contract_generate_due`:
 * el periodo se cobra completo si inicia dentro de la vigencia, con los conceptos vigentes
 * ese día, y vence `payment_term_days` después de iniciar.
 */
export const serviceToCashFlowItems = (service: CashFlowServiceSource, until: string): CashFlowItem[] => {
  if (service.status !== 'active' || !service.next_charge_date) return []
  const charged = new Set(service.charged_periods)
  const { start_date: start, billing_period: period, billing_interval: interval } = service
  const items: CashFlowItem[] = []
  const first = servicePeriodIndexFrom(start, period, interval, service.next_charge_date)
  for (let index = first; ; index += 1) {
    const periodStart = servicePeriodStart(start, period, interval, index)
    const date = shiftDateKey(periodStart, service.payment_term_days)
    if (periodStart > service.end_date || date > until || toEpochDay(periodStart) === null) break
    if (charged.has(periodStart)) continue
    const amount = serviceContractTotals(service.lines, periodStart).total
    if (amount <= 0.005) continue
    items.push({
      id: `${service.id}:${periodStart}`,
      kind: 'service',
      label: `${service.contract_number} · ${service.name}`,
      counterparty: service.partner_name?.trim() || null,
      date,
      amount,
      href: `/admin/services/${service.id}`
    })
  }
  return items
}

/** Cargo ya generado cuya orden sigue en borrador → estimado, con el importe y la fecha de la orden. */
export const serviceDraftToCashFlowItem = (order: CashFlowOrderSource, companyCurrency: string): CashFlowItem | null => {
  const mapped = orderToCashFlowItem(order, companyCurrency)
  return mapped && order.order_type === 'sale' ? { ...mapped, kind: 'service' } : null
}

// ────────────────────────────────────────────────────────────────────────────
// Proyección
// ────────────────────────────────────────────────────────────────────────────

const emptyBucket = (): CashFlowBucket => ({ inflows: 0, outflows: 0, items: [] })

const addToBucket = (bucket: { inflows: number; outflows: number; items: CashFlowItem[] }, item: CashFlowItem) => {
  if (cashFlowDirection(item.kind) === 'in') bucket.inflows = roundCents(bucket.inflows + item.amount)
  else bucket.outflows = roundCents(bucket.outflows + item.amount)
  bucket.items.push(item)
}

const byDateThenAmount = (a: CashFlowItem, b: CashFlowItem): number =>
  a.date === b.date ? b.amount - a.amount : a.date.localeCompare(b.date)

export interface BuildCashFlowInput {
  /** Hoy en `YYYY-MM-DD` local (`localDateKey()`). */
  today: string
  /** Dinero disponible hoy (bancos + caja). Lo escribe el usuario. */
  startingBalance: number
  items: CashFlowItem[]
  weeks?: number
  /** Suma los cargos de servicios al saldo. Con `false` se muestran, pero no cuentan. */
  includeEstimates?: boolean
}

export const buildCashFlowForecast = ({
  today,
  startingBalance,
  items,
  weeks = DEFAULT_FORECAST_WEEKS,
  includeEstimates = true
}: BuildCashFlowInput): CashFlowForecast => {
  const weekCount = Math.min(Math.max(Math.floor(weeks) || DEFAULT_FORECAST_WEEKS, 1), MAX_FORECAST_WEEKS)
  const firstMonday = weekStart(today)
  const horizonEnd = shiftDateKey(firstMonday, weekCount * 7 - 1)

  const buckets = Array.from({ length: weekCount }, (_, i) => {
    const start = shiftDateKey(firstMonday, i * 7)
    return { start, end: shiftDateKey(start, 6), inflows: 0, outflows: 0, estimated: 0, items: [] as CashFlowItem[] }
  })
  const overdue = emptyBucket()
  const later = emptyBucket()
  const unconfirmed = { amount: 0, items: [] as CashFlowItem[] }

  for (const item of [...items].sort(byDateThenAmount)) {
    if (!(item.amount > 0.005)) continue
    const isEstimate = isCashFlowEstimate(item.kind)
    if (isEstimate && item.date < today) {
      unconfirmed.amount = roundCents(unconfirmed.amount + item.amount)
      unconfirmed.items.push(item)
      continue
    }
    if (isEstimate && item.date > horizonEnd) continue
    if (item.date < today) { addToBucket(overdue, item); continue }
    if (item.date > horizonEnd) { addToBucket(later, item); continue }
    const index = Math.floor(((toEpochDay(item.date) ?? 0) - (toEpochDay(firstMonday) ?? 0)) / 7)
    const bucket = buckets[index]
    if (!bucket) continue
    if (isEstimate) {
      bucket.estimated = roundCents(bucket.estimated + item.amount)
      bucket.items.push(item)
    } else addToBucket(bucket, item)
  }

  let running = roundCents(Number(startingBalance) || 0)
  let firstNegativeWeek: string | null = null
  let lowestClosing = running
  const result: CashFlowWeek[] = buckets.map((b) => {
    const opening = running
    const net = roundCents(b.inflows + (includeEstimates ? b.estimated : 0) - b.outflows)
    running = roundCents(opening + net)
    if (running < -0.005 && firstNegativeWeek === null) firstNegativeWeek = b.start
    lowestClosing = Math.min(lowestClosing, running)
    return { ...b, opening, net, closing: running }
  })

  const inflows = roundCents(result.reduce((s, w) => s + w.inflows, 0))
  const outflows = roundCents(result.reduce((s, w) => s + w.outflows, 0))
  const estimated = roundCents(result.reduce((s, w) => s + w.estimated, 0))

  return {
    today,
    startingBalance: roundCents(Number(startingBalance) || 0),
    weeks: result,
    overdue,
    later,
    unconfirmed,
    totals: { inflows, outflows, estimated, net: roundCents(inflows + (includeEstimates ? estimated : 0) - outflows), closing: running },
    firstNegativeWeek,
    lowestClosing: roundCents(lowestClosing)
  }
}

/**
 * Convierte lo que escribe el usuario en el saldo inicial a número.
 * Acepta «12,500.50», «$12500», «-300». Vacío o inválido = 0.
 */
export const parseStartingBalance = (value: string | number | null | undefined): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? roundCents(value) : 0
  const cleaned = (value ?? '').replace(/[\s$,]/g, '')
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? roundCents(parsed) : 0
}
