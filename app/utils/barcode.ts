/**
 * Códigos de barras generados en el cliente, sin librerías ni servicios externos.
 *
 * - EAN-13 cuando el valor son 13 dígitos con dígito verificador válido (el
 *   código que traen los productos de fabricante).
 * - Code 128 en cualquier otro caso: SKU, códigos internos o números de otra
 *   longitud. Lee cualquier ASCII imprimible y comprime las series de dígitos
 *   con el juego C para que la etiqueta quepa en anchos pequeños.
 *
 * Funciones puras (probadas en `tests/utils/barcode.test.ts`). El resultado es
 * una lista de módulos (barra / espacio) que `barcodeSvg` convierte en SVG.
 */

export type BarcodeKind = 'ean13' | 'code128'

export interface Barcode {
  kind: BarcodeKind
  /** Valor codificado, tal como lo leerá el escáner. */
  value: string
  /** Un elemento por módulo: `true` = barra, `false` = espacio. Sin zona de silencio. */
  modules: boolean[]
}

// ── Code 128 ────────────────────────────────────────────────────────────────

/**
 * Anchos (barra, espacio, barra, espacio, barra, espacio) de los valores 0–105
 * y del símbolo de paro (106, siete anchos). Cada patrón suma 11 módulos; el de
 * paro, 13.
 */
export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
]

const CODE_B = 100
const CODE_C = 99
const START_B = 104
const START_C = 105
const STOP = 106

const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9'

const digitRunLength = (value: string, from: number): number => {
  let i = from
  while (isDigit(value[i])) i++
  return i - from
}

/** Solo ASCII imprimible (espacio a `~`), que es lo que cubre el juego B. */
const isCode128B = (value: string): boolean => /^[\x20-\x7E]+$/.test(value)

/**
 * Codewords de Code 128 para un valor, con inicio, dígito de control y paro.
 * Devuelve `null` si el valor está vacío o tiene caracteres fuera de ASCII imprimible.
 */
export const encodeCode128 = (value: string): number[] | null => {
  if (!value || !isCode128B(value)) return null

  const codes: number[] = []
  const leadingDigits = digitRunLength(value, 0)
  // El juego C conviene desde el inicio si el valor empieza con 4 o más dígitos.
  let set: 'B' | 'C' = leadingDigits >= 4 ? 'C' : 'B'
  codes.push(set === 'C' ? START_C : START_B)

  let i = 0
  while (i < value.length) {
    if (set === 'C') {
      if (isDigit(value[i]) && isDigit(value[i + 1])) {
        codes.push(Number(value.slice(i, i + 2)))
        i += 2
        continue
      }
      codes.push(CODE_B)
      set = 'B'
      continue
    }

    // Juego B: cambia a C solo si la serie de dígitos ahorra espacio.
    const run = digitRunLength(value, i)
    const atEnd = i + run === value.length
    if (run >= 6 || (atEnd && run >= 4)) {
      if (run % 2 === 1) {
        // Un dígito suelto se queda en B para que C reciba pares completos.
        codes.push(value.charCodeAt(i) - 32)
        i++
      }
      codes.push(CODE_C)
      set = 'C'
      continue
    }
    codes.push(value.charCodeAt(i) - 32)
    i++
  }

  const checksum = codes.reduce((sum, code, index) => sum + code * (index === 0 ? 1 : index), 0) % 103
  codes.push(checksum, STOP)
  return codes
}

const widthsToModules = (widths: string): boolean[] => {
  const modules: boolean[] = []
  for (let i = 0; i < widths.length; i++) {
    const bar = i % 2 === 0
    for (let w = 0; w < Number(widths[i]); w++) modules.push(bar)
  }
  return modules
}

// ── EAN-13 ──────────────────────────────────────────────────────────────────

const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111']
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100']
/** Paridad (L/G) de los 6 dígitos izquierdos según el primer dígito. */
export const EAN_PARITY: readonly string[] = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

/** Dígito verificador EAN/UPC (módulo 10, pesos 1 y 3 desde la izquierda en EAN-13). */
export const eanCheckDigit = (digits12: string): number => {
  let sum = 0
  for (let i = 0; i < digits12.length; i++) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return (10 - (sum % 10)) % 10
}

export const isValidEan13 = (value: string): boolean =>
  /^\d{13}$/.test(value) && eanCheckDigit(value.slice(0, 12)) === Number(value[12])

const encodeEan13Modules = (value: string): boolean[] => {
  const parity = EAN_PARITY[Number(value[0])] ?? EAN_PARITY[0]!
  let bits = '101'
  for (let i = 1; i <= 6; i++) {
    const digit = Number(value[i])
    bits += parity[i - 1] === 'G' ? EAN_G[digit] : EAN_L[digit]
  }
  bits += '01010'
  for (let i = 7; i <= 12; i++) bits += EAN_R[Number(value[i])]
  bits += '101'
  return bits.split('').map(b => b === '1')
}

// ── API pública ─────────────────────────────────────────────────────────────

/**
 * Elige la simbología según el valor y devuelve sus módulos.
 * `null` si el valor está vacío o no se puede codificar (por ejemplo, con acentos).
 */
export const buildBarcode = (raw: string | null | undefined): Barcode | null => {
  const value = String(raw ?? '').trim()
  if (!value) return null

  if (isValidEan13(value)) {
    return { kind: 'ean13', value, modules: encodeEan13Modules(value) }
  }

  const codes = encodeCode128(value)
  if (!codes) return null
  const modules = codes.flatMap(code => widthsToModules(CODE128_PATTERNS[code] ?? ''))
  return { kind: 'code128', value, modules }
}

export interface BarcodeSvgOptions {
  /** Alto de las barras en unidades del SVG. */
  height?: number
  /** Módulos de zona de silencio a cada lado (los escáneres necesitan ≥10). */
  quietZone?: number
}

/**
 * SVG del código de barras. Usa `viewBox` y `preserveAspectRatio="none"`: el
 * contenedor decide el tamaño impreso y las barras conservan su proporción.
 */
export const barcodeSvg = (barcode: Barcode, options: BarcodeSvgOptions = {}): string => {
  const height = options.height ?? 50
  const quiet = options.quietZone ?? 10
  const width = barcode.modules.length + quiet * 2

  const rects: string[] = []
  let i = 0
  while (i < barcode.modules.length) {
    if (!barcode.modules[i]) { i++; continue }
    const start = i
    while (barcode.modules[i]) i++
    rects.push(`<rect x="${start + quiet}" y="0" width="${i - start}" height="${height}"/>`)
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Código de barras"><rect width="${width}" height="${height}" fill="#fff"/><g fill="#000">${rects.join('')}</g></svg>`
}
