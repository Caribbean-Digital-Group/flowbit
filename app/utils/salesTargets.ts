import { addDaysToDateKey } from './dates'

/**
 * Metas de venta (TRY-126): avance y ritmo, sin acceso a datos.
 * Día hábil = lunes a viernes; no descuenta días festivos. Ver docs/sales-targets.md.
 */
export type SalesTargetStatus = 'none' | 'reached' | 'on_track' | 'behind' | 'missed'

export interface SalesTargetProgress {
  status: SalesTargetStatus
  /** Porcentaje de la meta, sin tope; `null` si no hay meta. */
  percent: number | null
  /** Lo que falta para la meta; nunca negativo. */
  remaining: number
  /** Días hábiles que quedan en el mes, con hoy incluido. */
  daysLeft: number
  /** Venta necesaria por día hábil; `null` si ya se cumplió, no hay meta o no quedan días. */
  neededPerDay: number | null
}

export const SALES_TARGET_STATUS_LABELS: Record<SalesTargetStatus, string> = {
  none: 'Sin meta',
  reached: 'Cumplida',
  on_track: 'En ritmo',
  behind: 'Por debajo del ritmo',
  missed: 'No cumplida'
}

export const SALES_TARGET_BADGES: Record<SalesTargetStatus, 'primary' | 'secondary' | 'success' | 'warning' | 'danger'> = {
  none: 'secondary',
  reached: 'success',
  on_track: 'primary',
  behind: 'warning',
  missed: 'danger'
}

export const SALES_TARGET_BAR_CLASSES: Record<SalesTargetStatus, string> = {
  none: 'bg-slate-300',
  reached: 'bg-emerald-500',
  on_track: 'bg-indigo-500',
  behind: 'bg-amber-500',
  missed: 'bg-rose-500'
}

const pad = (value: number): string => String(value).padStart(2, '0')
const monthStart = (year: number, month: number): string => `${year}-${pad(month)}-01`
const nextMonthStart = (year: number, month: number): string =>
  month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1)

/** Días de lunes a viernes entre `from` (incluido) y `to` (excluido), como `YYYY-MM-DD`. */
export const countBusinessDays = (from: string, to: string): number => {
  let days = 0
  for (let key = from; key < to; key = addDaysToDateKey(key, 1)) {
    const weekday = new Date(`${key}T00:00:00Z`).getUTCDay()
    if (weekday !== 0 && weekday !== 6) days += 1
  }
  return days
}

export const buildSalesTargetProgress = (
  { target, sold }: { target: number; sold: number },
  { year, month, today }: { year: number; month: number; today: string }
): SalesTargetProgress => {
  const start = monthStart(year, month)
  const end = nextMonthStart(year, month)
  const daysLeft = countBusinessDays(today > start ? today : start, end)
  if (target <= 0) return { status: 'none', percent: null, remaining: 0, daysLeft, neededPerDay: null }

  const percent = (sold / target) * 100
  const remaining = Math.max(0, Math.round((target - sold) * 100) / 100)
  if (remaining === 0) return { status: 'reached', percent, remaining, daysLeft, neededPerDay: null }
  if (today >= end) return { status: 'missed', percent, remaining, daysLeft: 0, neededPerDay: null }

  // Se compara contra los días ya terminados: hoy todavía puede vender.
  const total = countBusinessDays(start, end)
  const expected = target * ((total - daysLeft) / total)
  return {
    status: sold >= expected ? 'on_track' : 'behind',
    percent,
    remaining,
    daysLeft,
    neededPerDay: daysLeft > 0 ? remaining / daysLeft : null
  }
}

/** Monto capturado: acepta «$12,500.50»; vacío, negativo o texto cuenta como sin meta. */
export const parseTargetAmount = (value: string | undefined): number => {
  const amount = Number((value ?? '').replace(/[$,\s]/g, ''))
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0
}
