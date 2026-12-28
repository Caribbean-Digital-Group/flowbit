/**
 * Fechas de calendario en la hora local del navegador.
 *
 * `new Date().toISOString().slice(0, 10)` devuelve la fecha en UTC: en México
 * (UTC−6) cambia a las 18:00, así que por la tarde «hoy» sale como mañana.
 * Para cualquier fecha de calendario que ve o captura el usuario (fecha de una
 * orden, de un cobro, el «hoy» de la agenda) usa estos helpers.
 */

/** `YYYY-MM-DD` de un `Date` en la hora local. Por defecto, hoy. */
export const localDateKey = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Lee una fecha de calendario (columna `DATE`, `YYYY-MM-DD`) como medianoche
 * **local**. `new Date('2026-12-16')` la toma como medianoche UTC y en México
 * se muestra el 15. Un timestamp completo (`created_at`, `paid_at`) se lee tal cual.
 * Devuelve `null` si el valor está vacío o no es una fecha válida.
 */
export const parseCalendarDate = (value: string | Date | null | undefined): Date | null => {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const match = DATE_KEY_PATTERN.exec(value)
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Formatea en `es-MX` una fecha de calendario o un timestamp sin correr el día.
 * Por defecto `dateStyle: 'medium'` («16 dic 2026»); `fallback` cuando no hay fecha.
 */
export const formatCalendarDate = (
  value: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
  fallback = '—'
): string => {
  const date = parseCalendarDate(value)
  return date ? new Intl.DateTimeFormat('es-MX', options).format(date) : fallback
}

/** `YYYY-MM-DD` del primer día del mes `monthOffset` meses antes o después del de `date`. */
export const localMonthStartKey = (monthOffset = 0, date: Date = new Date()): string =>
  localDateKey(new Date(date.getFullYear(), date.getMonth() + monthOffset, 1))

/**
 * Suma (o resta) días a una clave `YYYY-MM-DD`. Opera en UTC sobre la clave,
 * que no tiene hora: el resultado no cambia con la zona ni con el horario de verano.
 */
export const addDaysToDateKey = (key: string, days: number): string => {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Rango de los últimos `days` días que termina en `today` (hoy local por defecto), ambos incluidos. */
export const trailingDateRange = (
  days: number,
  today: string = localDateKey()
): { from: string; to: string } => ({
  from: addDaysToDateKey(today, -(Math.max(1, days) - 1)),
  to: today
})
