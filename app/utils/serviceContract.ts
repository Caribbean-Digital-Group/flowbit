/**
 * Servicios: contratos de un cliente que se cobran de forma recurrente (TRY-169, TRY-170).
 *
 * Lógica pura del módulo: estados, periodicidad, periodos de cobro, importes, cargos por
 * periodo y normalización de filas. Los periodos son el espejo de las funciones SQL
 * `service_contract_period_start` y `service_contract_period_index_from`.
 * Documentación: docs/specs/services.md
 */
import type { Tables } from '../../types/database.types'
import type {
  ServiceBillingPeriod,
  ServiceChargeStatus,
  ServiceContractChargeRow,
  ServiceContractRow,
  ServiceContractStatus,
  ServiceTypeRow
} from '../../types/service.types'
import { addDaysToDateKey, formatCalendarDate } from './dates'

// ─── Estados ────────────────────────────────────────────────────────────────

export const SERVICE_CONTRACT_STATUSES: readonly ServiceContractStatus[] = ['draft', 'active', 'paused', 'ended', 'cancelled']

export const SERVICE_CONTRACT_STATUS_LABELS: Record<ServiceContractStatus, string> = {
  draft: 'Borrador',
  active: 'Activo',
  paused: 'Pausado',
  ended: 'Terminado',
  cancelled: 'Cancelado'
}

export const SERVICE_CONTRACT_STATUS_VARIANTS: Record<ServiceContractStatus, 'primary' | 'success' | 'warning' | 'danger'> = {
  draft: 'primary',
  active: 'success',
  paused: 'warning',
  ended: 'warning',
  cancelled: 'danger'
}

export const isServiceContractStatus = (value: unknown): value is ServiceContractStatus =>
  typeof value === 'string' && (SERVICE_CONTRACT_STATUSES as readonly string[]).includes(value)

// ─── Periodicidad ───────────────────────────────────────────────────────────

export const SERVICE_BILLING_PERIODS: readonly ServiceBillingPeriod[] = ['weekly', 'monthly', 'yearly']

export const isServiceBillingPeriod = (value: unknown): value is ServiceBillingPeriod =>
  typeof value === 'string' && (SERVICE_BILLING_PERIODS as readonly string[]).includes(value)

export interface ServiceBillingOption {
  /** `periodo:intervalo`, el valor del selector. */
  value: string
  label: string
  period: ServiceBillingPeriod
  interval: number
}

/** Periodicidades que ofrece el formulario. La base admite cualquier intervalo de 1 a 24. */
export const SERVICE_BILLING_OPTIONS: readonly ServiceBillingOption[] = [
  { value: 'weekly:1', label: 'Semanal', period: 'weekly', interval: 1 },
  { value: 'weekly:2', label: 'Quincenal (cada 2 semanas)', period: 'weekly', interval: 2 },
  { value: 'monthly:1', label: 'Mensual', period: 'monthly', interval: 1 },
  { value: 'monthly:2', label: 'Bimestral', period: 'monthly', interval: 2 },
  { value: 'monthly:3', label: 'Trimestral', period: 'monthly', interval: 3 },
  { value: 'monthly:6', label: 'Semestral', period: 'monthly', interval: 6 },
  { value: 'yearly:1', label: 'Anual', period: 'yearly', interval: 1 }
]

export const serviceBillingKey = (period: ServiceBillingPeriod, interval: number): string => `${period}:${interval}`

/** Lee `periodo:intervalo`; ante un valor desconocido devuelve mensual. */
export const parseServiceBillingKey = (key: string): { period: ServiceBillingPeriod; interval: number } => {
  const [period, rawInterval] = key.split(':')
  const interval = Number(rawInterval)
  if (!isServiceBillingPeriod(period) || !Number.isInteger(interval) || interval < 1 || interval > 24) {
    return { period: 'monthly', interval: 1 }
  }
  return { period, interval }
}

const BILLING_UNITS: Record<ServiceBillingPeriod, [string, string]> = {
  weekly: ['semana', 'semanas'],
  monthly: ['mes', 'meses'],
  yearly: ['año', 'años']
}

export const serviceBillingLabel = (period: ServiceBillingPeriod, interval: number): string => {
  const known = SERVICE_BILLING_OPTIONS.find(o => o.period === period && o.interval === interval)
  if (known) return known.label.replace(/ \(.*\)$/, '')
  const [, plural] = BILLING_UNITS[period]
  return `Cada ${interval} ${plural}`
}

// ─── Periodos de cobro ──────────────────────────────────────────────────────

const parseDateKey = (key: string): [number, number, number] | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate()

const toDateKey = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** Suma meses desde una fecha y recorta al último día si el mes destino es más corto. */
const addMonthsToDateKey = (key: string, months: number): string => {
  const parts = parseDateKey(key)
  if (!parts) return key
  const [year, month, day] = parts
  const total = year * 12 + (month - 1) + months
  const targetYear = Math.floor(total / 12)
  const targetMonth = (total % 12) + 1
  return toDateKey(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)))
}

/**
 * Inicio del periodo `index` (0 = el primero). Siempre se calcula desde la fecha
 * de inicio: un contrato que empieza el 31 corta el último día de los meses
 * cortos y vuelve al 31 en los largos.
 */
export const servicePeriodStart = (
  startDate: string,
  period: ServiceBillingPeriod,
  interval: number,
  index: number
): string => {
  if (period === 'weekly') return addDaysToDateKey(startDate, index * interval * 7)
  return addMonthsToDateKey(startDate, index * interval * (period === 'yearly' ? 12 : 1))
}

/** Último día del periodo `index`. */
export const servicePeriodEnd = (
  startDate: string,
  period: ServiceBillingPeriod,
  interval: number,
  index: number
): string => addDaysToDateKey(servicePeriodStart(startDate, period, interval, index + 1), -1)

/** Índice del primer periodo que inicia en `date` o después. */
export const servicePeriodIndexFrom = (
  startDate: string,
  period: ServiceBillingPeriod,
  interval: number,
  date: string
): number => {
  if (!parseDateKey(startDate) || !parseDateKey(date) || date <= startDate) return 0
  let index = 0
  // Las fechas `YYYY-MM-DD` se comparan como texto. El tope evita un ciclo sin fin ante datos corruptos.
  while (index < 5000 && servicePeriodStart(startDate, period, interval, index) < date) index += 1
  return index
}

/** Cuántos periodos se cobran entre el inicio y el fin del contrato (el último se cobra completo). */
export const countServicePeriods = (
  startDate: string,
  endDate: string,
  period: ServiceBillingPeriod,
  interval: number
): number => {
  if (!parseDateKey(startDate) || !parseDateKey(endDate) || endDate < startDate) return 0
  return servicePeriodIndexFrom(startDate, period, interval, addDaysToDateKey(endDate, 1))
}

/** `true` si el contrato termina justo al cierre de un periodo: no queda un periodo a medias. */
export const serviceEndsOnPeriodBoundary = (
  startDate: string,
  endDate: string,
  period: ServiceBillingPeriod,
  interval: number
): boolean => {
  if (!parseDateKey(startDate) || !parseDateKey(endDate) || endDate < startDate) return true
  const next = addDaysToDateKey(endDate, 1)
  const index = servicePeriodIndexFrom(startDate, period, interval, next)
  return servicePeriodStart(startDate, period, interval, index) === next
}

// ─── Conceptos e importes ───────────────────────────────────────────────────

export interface ServiceLineAmounts {
  quantity: number
  unit_price: number
  tax_rate: number
  is_base_rate: boolean
  active: boolean
  valid_from: string | null
  valid_to: string | null
}

const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100

/** La línea se cobra en los periodos que inician dentro de su vigencia. */
export const isServiceLineValidOn = (line: Pick<ServiceLineAmounts, 'active' | 'valid_from' | 'valid_to'>, date: string): boolean =>
  line.active
  && (!line.valid_from || line.valid_from <= date)
  && (!line.valid_to || line.valid_to >= date)

export interface ServiceContractTotals {
  untaxed: number
  tax: number
  total: number
}

/** Importe de un periodo que inicia en `date`: suma de los conceptos vigentes ese día. */
export const serviceContractTotals = (lines: readonly ServiceLineAmounts[], date: string): ServiceContractTotals => {
  let untaxed = 0
  let tax = 0
  for (const line of lines) {
    if (!isServiceLineValidOn(line, date)) continue
    const subtotal = roundMoney(Number(line.quantity) * Number(line.unit_price))
    untaxed += subtotal
    tax += roundMoney(subtotal * Number(line.tax_rate) / 100)
  }
  untaxed = roundMoney(untaxed)
  tax = roundMoney(tax)
  return { untaxed, tax, total: roundMoney(untaxed + tax) }
}

/** Tarifa base vigente (la que no tiene fecha de cierre), o `null`. */
export const currentServiceBaseRate = <T extends ServiceLineAmounts>(lines: readonly T[]): T | null =>
  lines.find(line => line.is_base_rate && line.active && !line.valid_to) ?? null

// ─── Vencimiento ────────────────────────────────────────────────────────────

/** Días que faltan para el fin del contrato; negativo si ya pasó. */
export const serviceDaysToExpiry = (endDate: string, today: string): number => {
  const end = parseDateKey(endDate)
  const now = parseDateKey(today)
  if (!end || !now) return 0
  return Math.round((Date.UTC(end[0], end[1] - 1, end[2]) - Date.UTC(now[0], now[1] - 1, now[2])) / 86_400_000)
}

/** Un servicio activo o pausado al que le quedan `expiry_notice_days` o menos. */
export const isServiceContractExpiring = (
  contract: Pick<ServiceContractRow, 'status' | 'end_date' | 'expiry_notice_days'>,
  today: string
): boolean => {
  if (contract.status !== 'active' && contract.status !== 'paused') return false
  const days = serviceDaysToExpiry(contract.end_date, today)
  return days >= 0 && days <= contract.expiry_notice_days
}

// ─── Historial ──────────────────────────────────────────────────────────────

export const SERVICE_CONTRACT_EVENT_LABELS: Record<string, string> = {
  created: 'Servicio creado',
  activated: 'Servicio activado',
  rate_changed: 'Cambio de tarifa',
  line_added: 'Cargo extra agregado',
  line_changed: 'Cargo extra modificado',
  paused: 'Servicio pausado',
  resumed: 'Servicio reanudado',
  renewed: 'Contrato renovado',
  cancelled: 'Servicio cancelado',
  ended: 'Contrato terminado',
  charge_generated: 'Cargo generado',
  charge_cancelled: 'Cargo cancelado',
  charge_failed: 'No se pudo generar el cargo'
}

export const serviceContractEventLabel = (eventType: string): string =>
  SERVICE_CONTRACT_EVENT_LABELS[eventType] ?? eventType

/**
 * Detalle legible de un evento del historial, a partir del JSON que guarda la base.
 * Devuelve cadena vacía si el evento no tiene nada que agregar a su título.
 */
export const describeServiceContractEvent = (eventType: string, details: unknown, currency = 'MXN'): string => {
  const data: Record<string, unknown> = details && typeof details === 'object' && !Array.isArray(details)
    ? details as Record<string, unknown>
    : {}
  const text = (key: string): string => (typeof data[key] === 'string' ? data[key] : '')
  const date = (key: string): string => formatCalendarDate(text(key), { dateStyle: 'medium' }, '')
  const money = (key: string): string => {
    const amount = Number(data[key])
    return Number.isFinite(amount) && data[key] !== null && data[key] !== undefined
      ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency || 'MXN' }).format(amount)
      : ''
  }

  switch (eventType) {
    case 'created':
      return text('contract_number') ? `Contrato ${text('contract_number')}` : ''
    case 'activated':
      return date('start_date') && date('end_date') ? `Vigencia del ${date('start_date')} al ${date('end_date')}` : ''
    case 'rate_changed':
      return [
        money('old_unit_price') && money('new_unit_price') ? `De ${money('old_unit_price')} a ${money('new_unit_price')}` : '',
        date('effective_date') ? `desde el ${date('effective_date')}` : ''
      ].filter(Boolean).join(' ')
    case 'line_added':
    case 'line_changed': {
      if (data.active === false) return text('description') ? `Se quitó «${text('description')}»` : ''
      return [text('description'), money('unit_price')].filter(Boolean).join(' · ')
    }
    case 'resumed':
      return date('next_charge_date') ? `Próximo cargo: ${date('next_charge_date')}` : ''
    case 'renewed':
      return date('old_end_date') && date('new_end_date')
        ? `La fecha de fin pasó del ${date('old_end_date')} al ${date('new_end_date')}`
        : ''
    case 'cancelled':
      return text('reason') ? `Motivo: ${text('reason')}` : ''
    case 'ended':
      return date('end_date') ? `La vigencia terminó el ${date('end_date')}` : ''
    case 'charge_generated':
      return [
        text('order_name') ? `${data.regenerated === true ? 'Orden nueva' : 'Orden'} ${text('order_name')}` : '',
        date('period_start') && date('period_end') ? `periodo del ${date('period_start')} al ${date('period_end')}` : '',
        money('amount_untaxed') ? `${money('amount_untaxed')} sin impuestos` : ''
      ].filter(Boolean).join(' · ')
    case 'charge_cancelled':
      return [
        text('order_name') ? `La orden ${text('order_name')} se ${data.order_deleted === true ? 'borró' : 'canceló'}` : '',
        date('period_start') ? `periodo que inicia el ${date('period_start')}` : ''
      ].filter(Boolean).join(' · ')
    case 'charge_failed':
      return text('error')
    default:
      return ''
  }
}

// ─── Normalización de filas ─────────────────────────────────────────────────

/**
 * Estado que se usa si la base devuelve un valor desconocido. El CHECK lo impide
 * hoy; si una migración agrega un estado antes de actualizar el cliente, el
 * servicio se muestra como borrador y no se ofrece ninguna acción de cobro.
 */
export const SERVICE_CONTRACT_STATUS_FALLBACK: ServiceContractStatus = 'draft'

export const toServiceContractRow = <T extends Tables<'service_contract'>>(row: T): Omit<T, 'status' | 'billing_period'> & Pick<ServiceContractRow, 'status' | 'billing_period'> => ({
  ...row,
  status: isServiceContractStatus(row.status) ? row.status : SERVICE_CONTRACT_STATUS_FALLBACK,
  billing_period: isServiceBillingPeriod(row.billing_period) ? row.billing_period : 'monthly'
})

export const toServiceTypeRow = (row: Tables<'service_type'>): ServiceTypeRow => ({
  ...row,
  default_billing_period: isServiceBillingPeriod(row.default_billing_period) ? row.default_billing_period : 'monthly'
})

// ─── Cargos por periodo ─────────────────────────────────────────────────────

export const SERVICE_CHARGE_STATUSES: readonly ServiceChargeStatus[] = ['generated', 'cancelled']

export const isServiceChargeStatus = (value: unknown): value is ServiceChargeStatus =>
  typeof value === 'string' && SERVICE_CHARGE_STATUSES.some(status => status === value)

/** Un estado desconocido se muestra como generado: no se ofrece regenerar algo que no se entiende. */
export const toServiceContractChargeRow = <T extends Tables<'service_contract_charge'>>(row: T): Omit<T, 'status'> & Pick<ServiceContractChargeRow, 'status'> => ({
  ...row,
  status: isServiceChargeStatus(row.status) ? row.status : 'generated'
})

/**
 * Hay un periodo por cobrar: el servicio está activo y su próximo corte ya llegó.
 * Es lo que decide si se ofrece «Generar ahora»; la base vuelve a comprobarlo.
 */
export const hasServiceChargeDue = (
  contract: Pick<ServiceContractRow, 'status' | 'next_charge_date' | 'end_date'>,
  today: string
): boolean =>
  contract.status === 'active'
  && !!contract.next_charge_date
  && contract.next_charge_date <= today
  && contract.next_charge_date <= contract.end_date

/** Datos de la orden que bastan para decir en qué va el cobro de un periodo. */
export interface ServiceChargeOrderState {
  order_state: string
  payment_status: string | null
  is_paid: boolean | null
}

export interface ServiceChargeProgress {
  label: string
  variant: 'primary' | 'success' | 'warning' | 'danger' | 'secondary'
}

/**
 * En qué va el cobro de un periodo, a partir de su cargo y de su orden:
 * por revisar (borrador) → por cobrar (confirmada) → pago parcial → pagado.
 */
export const serviceChargeProgress = (
  status: ServiceChargeStatus,
  order: ServiceChargeOrderState | null
): ServiceChargeProgress => {
  if (status === 'cancelled' || !order || order.order_state === 'cancel') return { label: 'Cancelado', variant: 'danger' }
  if (order.order_state === 'draft') return { label: 'Por revisar', variant: 'warning' }
  if (order.is_paid || order.payment_status === 'paid') return { label: 'Pagado', variant: 'success' }
  if (order.payment_status === 'condoned') return { label: 'Condonado', variant: 'secondary' }
  if (order.payment_status === 'partial') return { label: 'Pago parcial', variant: 'primary' }
  if (order.payment_status === 'overdue') return { label: 'Vencido', variant: 'danger' }
  return { label: 'Por cobrar', variant: 'primary' }
}

/** Resultado de «Generar ahora» (`generate_service_contract_charge`). */
export interface ServiceChargeRunResult {
  generated: number
  orderIds: string[]
}

export const toServiceChargeRunResult = (value: unknown): ServiceChargeRunResult => {
  const data: Record<string, unknown> = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  const orderIds = Array.isArray(data.order_ids)
    ? data.order_ids.filter((id): id is string => typeof id === 'string')
    : []
  const generated = Number(data.generated)
  return { generated: Number.isFinite(generated) ? generated : orderIds.length, orderIds }
}

/**
 * El intento más reciente de cobrar falló: el último evento de cargos del historial
 * (que llega del más nuevo al más viejo) es `charge_failed`. Devuelve su mensaje.
 */
export const latestServiceChargeFailure = (
  events: readonly { event_type: string; details: unknown }[]
): string | null => {
  const last = events.find(event => event.event_type === 'charge_generated' || event.event_type === 'charge_failed')
  if (!last || last.event_type !== 'charge_failed') return null
  const details = last.details
  const message = details && typeof details === 'object' && !Array.isArray(details)
    ? (details as Record<string, unknown>).error
    : null
  return typeof message === 'string' && message.trim() ? message : 'No se pudo generar el cargo.'
}

// ---------------------------------------------------------------------------
// Resumen: ingreso recurrente, por vencer y cargos por revisar (TRY-172)
// ---------------------------------------------------------------------------

/** Ingreso recurrente mensual de los servicios activos en una moneda, sin impuestos. */
export interface ServiceRecurringAmount {
  currency: string
  amount: number
  contracts: number
}

export interface ServiceExpiringNotice {
  id: string
  contract_number: string
  name: string
  end_date: string
  partner_name: string | null
}

/** Cargo cuya orden sigue en borrador: nadie la ha revisado ni confirmado. */
export interface ServicePendingCharge {
  id: string
  order_id: string
  order_name: string | null
  amount_total: number
  currency: string
  contract_id: string
  contract_number: string
  contract_name: string
  partner_name: string | null
  period_start: string
  period_end: string
}

/**
 * Respuesta de `service_contract_summary`. Las listas traen a lo más cinco elementos;
 * los contadores, el total.
 */
export interface ServiceContractSummary {
  activeCount: number
  recurring: ServiceRecurringAmount[]
  expiringCount: number
  expiring: ServiceExpiringNotice[]
  pendingCount: number
  pending: ServicePendingCharge[]
}

export const emptyServiceContractSummary = (): ServiceContractSummary => ({
  activeCount: 0,
  recurring: [],
  expiringCount: 0,
  expiring: [],
  pendingCount: 0,
  pending: []
})

const summaryRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null

const summaryText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null

const summaryNumber = (value: unknown): number => {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value)
  return Number.isFinite(n) ? n : 0
}

const summaryList = <T>(value: unknown, map: (item: Record<string, unknown>) => T | null): T[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => {
    const record = summaryRecord(item)
    const mapped = record ? map(record) : null
    return mapped ? [mapped] : []
  })

/** Normaliza el JSON del RPC. Cualquier cosa inesperada da un resumen vacío, nunca un error. */
export const toServiceContractSummary = (value: unknown): ServiceContractSummary => {
  const data = summaryRecord(value)
  if (!data) return emptyServiceContractSummary()

  const expiring = summaryList<ServiceExpiringNotice>(data.expiring, (item) => {
    const id = summaryText(item.id)
    const endDate = summaryText(item.end_date)
    if (!id || !endDate) return null
    return {
      id,
      contract_number: summaryText(item.contract_number) ?? '',
      name: summaryText(item.name) ?? '',
      end_date: endDate,
      partner_name: summaryText(item.partner_name)
    }
  })
  const pending = summaryList<ServicePendingCharge>(data.pending, (item) => {
    const id = summaryText(item.id)
    const orderId = summaryText(item.order_id)
    const contractId = summaryText(item.contract_id)
    if (!id || !orderId || !contractId) return null
    return {
      id,
      order_id: orderId,
      order_name: summaryText(item.order_name),
      amount_total: summaryNumber(item.amount_total),
      currency: summaryText(item.currency) ?? 'MXN',
      contract_id: contractId,
      contract_number: summaryText(item.contract_number) ?? '',
      contract_name: summaryText(item.contract_name) ?? '',
      partner_name: summaryText(item.partner_name),
      period_start: summaryText(item.period_start) ?? '',
      period_end: summaryText(item.period_end) ?? ''
    }
  })
  const recurring = summaryList<ServiceRecurringAmount>(data.recurring, (item) => {
    const currency = summaryText(item.currency)
    return currency
      ? { currency, amount: summaryNumber(item.amount), contracts: summaryNumber(item.contracts) }
      : null
  })

  return {
    activeCount: summaryNumber(data.active_count),
    recurring,
    // El contador nunca es menor que lo que trae la lista.
    expiringCount: Math.max(summaryNumber(data.expiring_count), expiring.length),
    expiring,
    pendingCount: Math.max(summaryNumber(data.pending_count), pending.length),
    pending
  }
}

/** Hay algo que mostrar: la empresa usa Servicios o le quedó algo pendiente. */
export const serviceSummaryHasContent = (summary: ServiceContractSummary): boolean =>
  summary.activeCount > 0 || summary.expiringCount > 0 || summary.pendingCount > 0

/** «Vence hoy», «Vence mañana», «Vence en 12 días». */
export const serviceExpiryLabel = (endDate: string, today: string): string => {
  const days = serviceDaysToExpiry(endDate, today)
  if (days < 0) return 'Ya venció'
  if (days === 0) return 'Vence hoy'
  if (days === 1) return 'Vence mañana'
  return `Vence en ${days} días`
}

// ---------------------------------------------------------------------------
// Del lead ganado al servicio (TRY-171)
// ---------------------------------------------------------------------------

/** Lo que el alta de un servicio toma de su lead de origen. */
export interface ServiceLeadSource {
  name: string | null
  partner_id: string | null
  responsible_partner_id: string | null
  description: string | null
}

export interface ServiceLeadPrefill {
  name: string
  partner_id: string
  /** Vacío = queda a nombre de quien crea el servicio. */
  salesperson_partner_id: string
  description: string
}

/**
 * Datos que el lead le hereda al servicio. El responsable del lead solo pasa como vendedor si quien
 * crea puede asignarlo (owner/admin) y sigue en el equipo; si no, la base rechazaría el alta.
 */
export const serviceContractPrefillFromLead = (
  lead: ServiceLeadSource,
  options: { canAssignSalesperson: boolean; teamPartnerIds: readonly string[] }
): ServiceLeadPrefill => {
  const responsible = lead.responsible_partner_id ?? ''
  const keepsResponsible = options.canAssignSalesperson && responsible !== '' && options.teamPartnerIds.includes(responsible)
  return {
    name: lead.name?.trim() ?? '',
    partner_id: lead.partner_id ?? '',
    salesperson_partner_id: keepsResponsible ? responsible : '',
    description: lead.description?.trim() ?? ''
  }
}
