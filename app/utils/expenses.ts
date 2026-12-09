/**
 * Módulo de Gastos: catálogos de estado y armado del estado de resultados.
 *
 * Funciones puras (sin Vue ni Supabase) para poder probarlas con Vitest
 * (`tests/utils/expenses.test.ts`).
 *
 * Regla del estado de resultados (base de caja, igual que el reporte de ventas):
 * - Ingresos = cobrado neto del mes (cobros − reembolsos, con IVA), de `get_sales_kpis`.
 * - Compras  = pagos a proveedores del mes (órdenes de compra), de `get_sales_kpis`.
 * - Gastos   = gastos en estado `paid`, por su total (subtotal + impuestos),
 *              en el mes de su fecha de pago (`paid_at`, o `expense_date` si falta).
 *   Los gastos en borrador, aprobados (aún sin pagar) o cancelados no cuentan.
 * - Resultado = ingresos − compras − gastos.
 */
import type { ExpenseStatus } from '../../types/expense.types'
import { roundMoney } from './orderMath'

export type ExpenseBadgeVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'warning'

export const EXPENSE_STATUSES: ExpenseStatus[] = ['draft', 'approved', 'paid', 'cancelled']

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  draft: 'Borrador',
  approved: 'Aprobado',
  paid: 'Pagado',
  cancelled: 'Cancelado'
}

export const EXPENSE_STATUS_VARIANTS: Record<ExpenseStatus, ExpenseBadgeVariant> = {
  draft: 'secondary',
  approved: 'warning',
  paid: 'success',
  cancelled: 'danger'
}

/** Clases de Tailwind por estado, para la columna `badge` del Datatable. */
export const EXPENSE_STATUS_BADGE_CLASSES: Record<ExpenseStatus, string> = {
  draft: 'bg-slate-100 text-slate-600',
  approved: 'bg-amber-100 text-amber-700',
  paid: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-red-100 text-red-700'
}

export const EXPENSE_STATUS_OPTIONS: { value: ExpenseStatus; label: string }[] =
  EXPENSE_STATUSES.map(value => ({ value, label: EXPENSE_STATUS_LABELS[value] }))

/** Nombre con que se agrupan los gastos sin categoría. */
export const EXPENSE_UNCATEGORIZED_LABEL = 'Sin categoría'

/** Colores sugeridos para las categorías (tokens de la paleta del panel). */
export const EXPENSE_CATEGORY_COLORS = [
  'slate', 'sky', 'indigo', 'violet', 'fuchsia', 'rose', 'amber', 'emerald', 'teal'
] as const

export type ExpenseCategoryColor = typeof EXPENSE_CATEGORY_COLORS[number]

export const EXPENSE_CATEGORY_COLOR_LABELS: Record<ExpenseCategoryColor, string> = {
  slate: 'Gris',
  sky: 'Celeste',
  indigo: 'Índigo',
  violet: 'Violeta',
  fuchsia: 'Fucsia',
  rose: 'Rosa',
  amber: 'Ámbar',
  emerald: 'Esmeralda',
  teal: 'Verde azulado'
}

/** Clases literales (para que Tailwind v4 las detecte) del punto de color de una categoría. */
export const EXPENSE_CATEGORY_DOT_CLASSES: Record<ExpenseCategoryColor, string> = {
  slate: 'bg-slate-400',
  sky: 'bg-sky-500',
  indigo: 'bg-indigo-500',
  violet: 'bg-violet-500',
  fuchsia: 'bg-fuchsia-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  teal: 'bg-teal-500'
}

export const isExpenseCategoryColor = (value: string | null | undefined): value is ExpenseCategoryColor =>
  !!value && (EXPENSE_CATEGORY_COLORS as readonly string[]).includes(value)

export const isExpenseStatus = (value: string | null | undefined): value is ExpenseStatus =>
  !!value && (EXPENSE_STATUSES as string[]).includes(value)

/** Total del gasto: subtotal + impuestos, redondeado a centavos. */
export const expenseTotal = (amount: number | null | undefined, taxAmount: number | null | undefined): number =>
  roundMoney((Number(amount) || 0) + (Number(taxAmount) || 0))

/** Solo los gastos pagados cuentan en el estado de resultados (base de caja). */
export const countsInProfitLoss = (status: ExpenseStatus): boolean => status === 'paid'

/** Meses `YYYY-MM` entre dos fechas `YYYY-MM-DD` (ambas incluidas). */
export const monthsInRange = (from: string, to: string): string[] => {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  if (!fy || !fm || !ty || !tm) return []

  const months: string[] = []
  let year = fy
  let month = fm
  while (year < ty || (year === ty && month <= tm)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`)
    month += 1
    if (month > 12) { month = 1; year += 1 }
    if (months.length > 1200) break
  }
  return months
}

/** «2026-03» → «mar 2026». */
export const formatExpenseMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number)
  if (!y || !m) return month
  const label = new Date(y, m - 1, 1).toLocaleDateString('es-MX', { month: 'short', year: 'numeric' })
  return label.replace(/\./g, '')
}

// ─── Estado de resultados ───────────────────────────────────────────────────

export interface ProfitLossMonthInput {
  /** `YYYY-MM` */
  month: string
  /** Cobrado neto del mes (con IVA). */
  income: number
  /** Pagado a proveedores en el mes. */
  purchases: number
}

export interface ProfitLossExpenseInput {
  /** `expense_date` (`YYYY-MM-DD`). */
  date: string
  /** `paid_at` (`YYYY-MM-DD`); si falta se usa `date`. */
  paidAt?: string | null
  /** Total del gasto (subtotal + impuestos). */
  amount: number
  category: string | null
  status: ExpenseStatus
}

export interface ProfitLossRow {
  month: string
  income: number
  purchases: number
  expenses: number
  expensesByCategory: Record<string, number>
  net: number
}

export interface ProfitLossTotals {
  income: number
  purchases: number
  expenses: number
  expensesByCategory: Record<string, number>
  net: number
}

export interface ProfitLoss {
  rows: ProfitLossRow[]
  totals: ProfitLossTotals
  /** Categorías con gasto en el periodo, de mayor a menor importe. */
  categories: string[]
}

export interface BuildProfitLossInput {
  /** Inicio del periodo (`YYYY-MM-DD`). */
  from: string
  /** Fin del periodo (`YYYY-MM-DD`). */
  to: string
  monthly: ProfitLossMonthInput[]
  expenses: ProfitLossExpenseInput[]
}

const addTo = (bucket: Record<string, number>, key: string, value: number): void => {
  bucket[key] = roundMoney((bucket[key] ?? 0) + value)
}

/**
 * Arma el estado de resultados mensual del periodo [from, to].
 * Todos los meses del periodo aparecen, aunque no tengan movimientos.
 * Los gastos fuera del periodo o que no están pagados se ignoran.
 */
export const buildProfitLoss = ({ from, to, monthly, expenses }: BuildProfitLossInput): ProfitLoss => {
  const months = monthsInRange(from, to)
  const rows = new Map<string, ProfitLossRow>(
    months.map(month => [month, { month, income: 0, purchases: 0, expenses: 0, expensesByCategory: {}, net: 0 }])
  )

  for (const m of monthly) {
    const row = rows.get(m.month.slice(0, 7))
    if (!row) continue
    row.income = roundMoney(row.income + (Number(m.income) || 0))
    row.purchases = roundMoney(row.purchases + (Number(m.purchases) || 0))
  }

  for (const e of expenses) {
    if (!countsInProfitLoss(e.status)) continue
    const day = e.paidAt || e.date
    if (!day || day < from || day > to) continue
    const row = rows.get(day.slice(0, 7))
    if (!row) continue
    const value = Number(e.amount) || 0
    row.expenses = roundMoney(row.expenses + value)
    addTo(row.expensesByCategory, e.category?.trim() || EXPENSE_UNCATEGORIZED_LABEL, value)
  }

  const totals: ProfitLossTotals = { income: 0, purchases: 0, expenses: 0, expensesByCategory: {}, net: 0 }
  const list = [...rows.values()]
  for (const row of list) {
    row.net = roundMoney(row.income - row.purchases - row.expenses)
    totals.income = roundMoney(totals.income + row.income)
    totals.purchases = roundMoney(totals.purchases + row.purchases)
    totals.expenses = roundMoney(totals.expenses + row.expenses)
    for (const [category, value] of Object.entries(row.expensesByCategory)) {
      addTo(totals.expensesByCategory, category, value)
    }
  }
  totals.net = roundMoney(totals.income - totals.purchases - totals.expenses)

  const categories = Object.entries(totals.expensesByCategory)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([category]) => category)

  return { rows: list, totals, categories }
}

// ─── Presupuestos por categoría (TRY-92) ────────────────────────────────────
//
// Ejercido = la misma cifra del estado de resultados: gastos pagados, por su
// total con IVA, en el mes de su fecha de pago. Un presupuesto de 0 equivale
// a «sin presupuesto».

/** Umbrales de aviso, en porcentaje del presupuesto del mes. */
export const EXPENSE_BUDGET_THRESHOLDS = [80, 100] as const

export type ExpenseBudgetThreshold = typeof EXPENSE_BUDGET_THRESHOLDS[number]

/** `none` sin presupuesto · `ok` < 80 % · `warning` ≥ 80 % · `over` ≥ 100 %. */
export type ExpenseBudgetLevel = 'none' | 'ok' | 'warning' | 'over'

export const EXPENSE_BUDGET_LEVEL_LABELS: Record<ExpenseBudgetLevel, string> = {
  none: 'Sin presupuesto',
  ok: 'En presupuesto',
  warning: 'Cerca del límite',
  over: 'Presupuesto agotado'
}

/** Clases literales de la barra de avance por nivel. */
export const EXPENSE_BUDGET_BAR_CLASSES: Record<ExpenseBudgetLevel, string> = {
  none: 'bg-slate-300',
  ok: 'bg-emerald-500',
  warning: 'bg-amber-500',
  over: 'bg-rose-500'
}

/** Clases literales del texto del porcentaje por nivel. */
export const EXPENSE_BUDGET_TEXT_CLASSES: Record<ExpenseBudgetLevel, string> = {
  none: 'text-slate-400',
  ok: 'text-emerald-700',
  warning: 'text-amber-700',
  over: 'text-rose-600'
}

/** Porcentaje ejercido (0–∞), o `null` si no hay presupuesto. */
export const budgetUsage = (spent: number, budget: number): number | null => {
  const b = Number(budget) || 0
  if (b <= 0) return null
  return Math.round(((Number(spent) || 0) / b) * 1000) / 10
}

/**
 * Mayor umbral alcanzado (80 o 100), o `null` si no se alcanzó ninguno.
 * Compara sin redondear: 799.99 de 1000 todavía no llega al 80 %.
 */
export const budgetThresholdReached = (spent: number, budget: number): ExpenseBudgetThreshold | null => {
  const b = Number(budget) || 0
  if (b <= 0) return null
  const s = Number(spent) || 0
  let reached: ExpenseBudgetThreshold | null = null
  for (const t of EXPENSE_BUDGET_THRESHOLDS) if (s * 100 >= t * b) reached = t
  return reached
}

export const budgetLevel = (spent: number, budget: number): ExpenseBudgetLevel => {
  if ((Number(budget) || 0) <= 0) return 'none'
  const reached = budgetThresholdReached(spent, budget)
  if (reached === 100) return 'over'
  if (reached === 80) return 'warning'
  return 'ok'
}

/** Llave `YYYY-MM` de un año y mes (mes 1–12). */
export const budgetMonthKey = (year: number, month: number): string =>
  `${year}-${String(month).padStart(2, '0')}`

/** Mes anterior de un año y mes (mes 1–12). */
export const previousBudgetMonth = (year: number, month: number): { year: number; month: number } =>
  month <= 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }

export interface ExpenseBudgetInput {
  categoryId: string
  year: number
  month: number
  amount: number
}

/**
 * Copia los presupuestos de un mes a otro. Devuelve las celdas del mes destino
 * (solo las categorías con presupuesto > 0 en el mes de origen).
 */
export const copyBudgetMonth = (
  budgets: ExpenseBudgetInput[],
  from: { year: number; month: number },
  to: { year: number; month: number }
): ExpenseBudgetInput[] => {
  const byCategory = new Map<string, number>()
  for (const b of budgets) {
    if (b.year !== from.year || b.month !== from.month) continue
    const amount = Number(b.amount) || 0
    if (amount <= 0) continue
    byCategory.set(b.categoryId, roundMoney((byCategory.get(b.categoryId) ?? 0) + amount))
  }
  return [...byCategory.entries()].map(([categoryId, amount]) => ({
    categoryId,
    year: to.year,
    month: to.month,
    amount
  }))
}

/**
 * Suma de presupuestos por categoría dentro de un rango de meses `YYYY-MM`
 * (ambos incluidos). Sirve para la columna «Presupuesto» del estado de resultados.
 */
export const sumBudgetsInRange = (
  budgets: ExpenseBudgetInput[],
  fromMonth: string,
  toMonth: string
): Record<string, number> => {
  const totals: Record<string, number> = {}
  for (const b of budgets) {
    const key = budgetMonthKey(b.year, b.month)
    if (key < fromMonth || key > toMonth) continue
    const amount = Number(b.amount) || 0
    if (amount <= 0) continue
    addTo(totals, b.categoryId, amount)
  }
  return totals
}

export interface ExpenseBudgetStatusInput {
  categoryId: string
  categoryName: string
  budget: number
  spent: number
}

export interface ExpenseBudgetAlert {
  categoryId: string
  categoryName: string
  threshold: ExpenseBudgetThreshold
  usage: number
  budget: number
  spent: number
}

/**
 * Avisos de la campana para un mes: una entrada por categoría con el mayor
 * umbral alcanzado (80 % o 100 %). Así cada umbral se avisa una sola vez y el
 * aviso del 100 % sustituye al del 80 %. Ordenados de mayor a menor avance.
 */
export const buildBudgetAlerts = (rows: ExpenseBudgetStatusInput[]): ExpenseBudgetAlert[] =>
  rows
    .map((row) => {
      const threshold = budgetThresholdReached(row.spent, row.budget)
      const usage = budgetUsage(row.spent, row.budget)
      if (threshold === null || usage === null) return null
      return {
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        threshold,
        usage,
        budget: roundMoney(Number(row.budget) || 0),
        spent: roundMoney(Number(row.spent) || 0)
      }
    })
    .filter((a): a is ExpenseBudgetAlert => a !== null)
    .sort((a, b) => b.usage - a.usage || a.categoryName.localeCompare(b.categoryName, 'es'))
