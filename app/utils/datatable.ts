import type { CsvCell } from './csv'

/**
 * Utilidades puras de `Datatable.vue`: leer una celda, convertirla a texto o
 * número y comparar dos celdas al ordenar. Viven aquí para probarlas sin montar
 * el componente y para que el componente no use `any`.
 */

/** Valor de una celda leído por clave, con soporte de claves anidadas (`user.name`). */
export const getCellValue = (row: object, key: string): unknown => {
  return key.split('.').reduce<unknown>((value, part) => {
    if (value === null || typeof value !== 'object') return undefined
    return (value as Record<string, unknown>)[part]
  }, row)
}

/** Texto para mostrar, buscar o usar como llave de badge. `null`/`undefined` → ''. */
export const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

/** Número para moneda o barras de progreso. Lo que no es numérico cuenta como 0. */
export const cellNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

/**
 * Compara dos celdas en orden ascendente: vacíos primero, números como números
 * y el resto como texto con reglas del español.
 */
export const compareCells = (a: unknown, b: unknown): number => {
  const aEmpty = a === null || a === undefined
  const bEmpty = b === null || b === undefined
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return -1
  if (bEmpty) return 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return cellText(a).localeCompare(cellText(b), 'es-MX')
}

/** Celda lista para `downloadCsv`: funciones y símbolos se exportan como texto. */
export const cellCsv = (value: unknown): CsvCell => {
  if (typeof value === 'function' || typeof value === 'symbol') return cellText(value)
  if (typeof value === 'bigint') return value.toString()
  return value as CsvCell
}
