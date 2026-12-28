/**
 * Registro de horas (TRY-46): cálculos puros para la semana de «Mis horas»,
 * el detalle de tarea y el avance horas registradas vs. estimadas.
 *
 * Sin dependencias de Vue ni de Supabase; probado en `tests/utils/timesheet.test.ts`.
 * Las fechas son de calendario (`YYYY-MM-DD`) en la hora local: nunca UTC.
 */
import { localDateKey } from './dates'

/** Tope por registro: igual al CHECK de `project_timesheet.hours`. */
export const MAX_HOURS_PER_ENTRY = 24

/** Desde este porcentaje de lo estimado, la tarea se marca en ámbar. */
export const HOURS_WARNING_RATIO = 0.8

/** Lo mínimo de un registro que necesitan los cálculos. */
export interface TimesheetEntryLike {
  task_id: string
  work_date: string
  hours: number | string
  billable?: boolean | null
  active?: boolean | null
}

const round2 = (value: number): number => Math.round(value * 100) / 100

const toHours = (value: number | string | null | undefined): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const isActive = (entry: TimesheetEntryLike): boolean => entry.active !== false

/** `Date` local (medianoche) a partir de `YYYY-MM-DD`. */
export const parseDateKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

/** Suma `days` días a una fecha `YYYY-MM-DD`. */
export const addDaysToKey = (key: string, days: number): string => {
  const date = parseDateKey(key)
  date.setDate(date.getDate() + days)
  return localDateKey(date)
}

export interface WeekRange {
  /** Lunes. */
  start: string
  /** Domingo. */
  end: string
  /** Los 7 días, de lunes a domingo. */
  days: string[]
}

/** Semana (lunes a domingo) que contiene `date`. */
export const weekRange = (date: Date | string = new Date()): WeekRange => {
  const base = typeof date === 'string' ? parseDateKey(date) : new Date(date.getFullYear(), date.getMonth(), date.getDate())
  // getDay(): 0 = domingo … 6 = sábado. Lunes como inicio.
  const offset = (base.getDay() + 6) % 7
  base.setDate(base.getDate() - offset)
  const start = localDateKey(base)
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i))
  return { start, end: days[6] ?? start, days }
}

/** Lunes de la semana desplazada `weeks` semanas desde la que contiene `key`. */
export const shiftWeek = (key: string, weeks: number): string =>
  weekRange(addDaysToKey(weekRange(key).start, weeks * 7)).start

/** Suma de horas de los registros activos. */
export const sumHours = (entries: readonly TimesheetEntryLike[]): number =>
  round2(entries.filter(isActive).reduce((acc, e) => acc + toHours(e.hours), 0))

/** Horas facturables de los registros activos (un registro sin el dato cuenta como facturable). */
export const sumBillableHours = (entries: readonly TimesheetEntryLike[]): number =>
  sumHours(entries.filter(e => e.billable !== false))

/** Registros activos agrupados por día. */
export const groupEntriesByDay = <T extends TimesheetEntryLike>(entries: readonly T[]): Record<string, T[]> => {
  const out: Record<string, T[]> = {}
  for (const entry of entries) {
    if (!isActive(entry)) continue
    const list = out[entry.work_date] ?? []
    list.push(entry)
    out[entry.work_date] = list
  }
  return out
}

/** Registros activos agrupados por tarea. */
export const groupEntriesByTask = <T extends TimesheetEntryLike>(entries: readonly T[]): Record<string, T[]> => {
  const out: Record<string, T[]> = {}
  for (const entry of entries) {
    if (!isActive(entry)) continue
    const list = out[entry.task_id] ?? []
    list.push(entry)
    out[entry.task_id] = list
  }
  return out
}

export interface WeekGridRow {
  taskId: string
  /** Horas por día (`YYYY-MM-DD` → horas); los 7 días siempre presentes. */
  hoursByDay: Record<string, number>
  total: number
}

export interface WeekGrid {
  rows: WeekGridRow[]
  /** Total por día de la semana. */
  dayTotals: Record<string, number>
  total: number
  billable: number
}

/**
 * Cuadrícula semanal tarea × día. Ignora registros archivados y los que caen
 * fuera de `days`. Las filas salen en el orden de `taskOrder` y después el resto,
 * por id, para que la vista sea estable.
 */
export const buildWeekGrid = (
  entries: readonly TimesheetEntryLike[],
  days: readonly string[],
  taskOrder: readonly string[] = []
): WeekGrid => {
  const daySet = new Set(days)
  const inWeek = entries.filter(e => isActive(e) && daySet.has(e.work_date))
  const emptyDays = (): Record<string, number> => Object.fromEntries(days.map(d => [d, 0]))

  const byTask = new Map<string, WeekGridRow>()
  const dayTotals = emptyDays()
  for (const entry of inWeek) {
    const hours = toHours(entry.hours)
    let row = byTask.get(entry.task_id)
    if (!row) {
      row = { taskId: entry.task_id, hoursByDay: emptyDays(), total: 0 }
      byTask.set(entry.task_id, row)
    }
    row.hoursByDay[entry.work_date] = round2((row.hoursByDay[entry.work_date] ?? 0) + hours)
    row.total = round2(row.total + hours)
    dayTotals[entry.work_date] = round2((dayTotals[entry.work_date] ?? 0) + hours)
  }

  const position = new Map(taskOrder.map((id, i) => [id, i]))
  const rows = [...byTask.values()].sort((a, b) => {
    const pa = position.get(a.taskId) ?? Number.MAX_SAFE_INTEGER
    const pb = position.get(b.taskId) ?? Number.MAX_SAFE_INTEGER
    return pa !== pb ? pa - pb : a.taskId.localeCompare(b.taskId)
  })

  return { rows, dayTotals, total: sumHours(inWeek), billable: sumBillableHours(inWeek) }
}

export type HoursProgressStatus = 'no_estimate' | 'ok' | 'warning' | 'over'

export interface HoursProgress {
  logged: number
  estimated: number
  /** Horas que quedan de lo estimado (nunca negativas). */
  remaining: number
  /** Horas por encima de lo estimado (0 si no se pasa). */
  overrun: number
  /** Porcentaje registrado sobre lo estimado; `null` sin estimación. */
  percent: number | null
  /** Ancho de una barra de avance, de 0 a 100. */
  barPercent: number
  status: HoursProgressStatus
}

/** Horas registradas contra estimadas: verde, ámbar desde el 80 %, rojo al pasarse. */
export const hoursProgress = (
  logged: number | string | null | undefined,
  estimated: number | string | null | undefined
): HoursProgress => {
  const l = round2(Math.max(0, toHours(logged)))
  const e = round2(Math.max(0, toHours(estimated)))

  if (e <= 0) {
    return { logged: l, estimated: 0, remaining: 0, overrun: 0, percent: null, barPercent: l > 0 ? 100 : 0, status: 'no_estimate' }
  }

  const ratio = l / e
  const status: HoursProgressStatus = l > e ? 'over' : ratio >= HOURS_WARNING_RATIO ? 'warning' : 'ok'
  return {
    logged: l,
    estimated: e,
    remaining: round2(Math.max(0, e - l)),
    overrun: round2(Math.max(0, l - e)),
    percent: Math.round(ratio * 100),
    barPercent: Math.min(100, Math.round(ratio * 100)),
    status
  }
}

const hoursNumberFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

/** `1.5` → `1.5 h`; `0` → `0 h`. */
export const formatLoggedHours = (hours: number | string | null | undefined): string =>
  `${hoursNumberFormat.format(round2(toHours(hours)))} h`

/** `1.5` → `1:30`. Útil para leer horas como en un reloj. */
export const formatHoursClock = (hours: number | string | null | undefined): string => {
  const totalMinutes = Math.round(Math.max(0, toHours(hours)) * 60)
  return `${Math.floor(totalMinutes / 60)}:${String(totalMinutes % 60).padStart(2, '0')}`
}

/**
 * Lee lo que el usuario escribe en «Horas»: `1.5`, `1,5` o `1:30`.
 * Devuelve `null` si no es un número válido entre 0 (exclusivo) y 24.
 */
export const parseHoursInput = (raw: string | number | null | undefined): number | null => {
  if (raw === null || raw === undefined) return null
  const text = String(raw).trim()
  if (!text) return null

  let value: number
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text)
  if (clock) {
    value = Number(clock[1]) + Number(clock[2]) / 60
  } else if (/^\d+([.,]\d+)?$/.test(text)) {
    value = Number(text.replace(',', '.'))
  } else {
    return null
  }

  value = round2(value)
  if (!(value > 0) || value > MAX_HOURS_PER_ENTRY) return null
  return value
}

const dayHeaderFormat = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric' })
const monthDayFormat = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
const fullFormat = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/** Encabezado corto de un día: «lun 7». */
export const formatDayHeader = (key: string): string => dayHeaderFormat.format(parseDateKey(key))

/** «7 dic – 13 dic 2026». */
export const formatWeekLabel = (range: Pick<WeekRange, 'start' | 'end'>): string =>
  `${monthDayFormat.format(parseDateKey(range.start))} – ${fullFormat.format(parseDateKey(range.end))}`
