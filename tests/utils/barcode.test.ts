import { describe, expect, it } from 'vitest'
import {
  CODE128_PATTERNS,
  EAN_PARITY,
  barcodeSvg,
  buildBarcode,
  eanCheckDigit,
  encodeCode128,
  isValidEan13
} from '../../app/utils/barcode'

/** Decodificador mínimo de Code 128 (B y C) para comprobar el ida y vuelta. */
const decodeCode128 = (modules: boolean[]): { codes: number[]; text: string } => {
  const widths: number[] = []
  let i = 0
  while (i < modules.length) {
    const value = modules[i]
    let w = 0
    while (i < modules.length && modules[i] === value) { w++; i++ }
    widths.push(w)
  }
  const codes: number[] = []
  let pos = 0
  while (pos < widths.length) {
    const size = widths.length - pos === 7 ? 7 : 6
    const pattern = widths.slice(pos, pos + size).join('')
    const code = CODE128_PATTERNS.indexOf(pattern)
    if (code < 0) throw new Error(`Patrón desconocido ${pattern}`)
    codes.push(code)
    pos += size
  }
  let set: 'B' | 'C' = codes[0] === 105 ? 'C' : 'B'
  let text = ''
  for (const code of codes.slice(1, -2)) {
    if (code === 100) { set = 'B'; continue }
    if (code === 99) { set = 'C'; continue }
    text += set === 'C' ? String(code).padStart(2, '0') : String.fromCharCode(code + 32)
  }
  return { codes, text }
}

const checksumOf = (codes: number[]): number =>
  codes.slice(0, -2).reduce((sum, code, index) => sum + code * (index === 0 ? 1 : index), 0) % 103

describe('CODE128_PATTERNS', () => {
  it('tiene 107 patrones únicos de 11 módulos (13 el de paro)', () => {
    expect(CODE128_PATTERNS).toHaveLength(107)
    expect(new Set(CODE128_PATTERNS).size).toBe(107)
    CODE128_PATTERNS.forEach((pattern, index) => {
      const sum = pattern.split('').reduce((a, b) => a + Number(b), 0)
      expect(sum).toBe(index === 106 ? 13 : 11)
    })
  })
})

describe('encodeCode128', () => {
  it('codifica texto en el juego B con su dígito de control', () => {
    const codes = encodeCode128('PJJ123C')!
    expect(codes[0]).toBe(104)
    expect(codes.slice(1, 8)).toEqual([48, 42, 42, 17, 18, 19, 35])
    expect(codes[8]).toBe(checksumOf(codes))
    expect(codes.at(-1)).toBe(106)
  })

  it('usa el juego C para valores numéricos', () => {
    const codes = encodeCode128('12345678')!
    expect(codes[0]).toBe(105)
    expect(codes.slice(1, 5)).toEqual([12, 34, 56, 78])
  })

  it('rechaza vacío y caracteres fuera de ASCII imprimible', () => {
    expect(encodeCode128('')).toBeNull()
    expect(encodeCode128('Café')).toBeNull()
    expect(encodeCode128('A\nB')).toBeNull()
  })

  it.each([
    'PJJ123C',
    'SKU-0001',
    '12345',
    '1234567',
    'AB1234567890',
    'A12345B',
    'x 9876543210 y',
    '000',
    '7501234567890X'
  ])('ida y vuelta de %s', (value) => {
    const barcode = buildBarcode(value)!
    expect(barcode.kind).toBe('code128')
    const { codes, text } = decodeCode128(barcode.modules)
    expect(text).toBe(value)
    expect(codes.at(-2)).toBe(checksumOf(codes))
  })

  it('comprime las series largas de dígitos', () => {
    const mixed = encodeCode128('AB1234567890')!
    // Inicio B, A, B, cambio a C, 5 pares, control y paro.
    expect(mixed).toHaveLength(1 + 2 + 1 + 5 + 2)
  })
})

describe('EAN-13', () => {
  it('calcula el dígito verificador', () => {
    expect(eanCheckDigit('400638133393')).toBe(1)
    expect(eanCheckDigit('750103131130')).toBe(9)
  })

  it('valida solo 13 dígitos con verificador correcto', () => {
    expect(isValidEan13('4006381333931')).toBe(true)
    expect(isValidEan13('4006381333932')).toBe(false)
    expect(isValidEan13('400638133393')).toBe(false)
    expect(isValidEan13('40063813339a1')).toBe(false)
  })

  it('usa la tabla de paridad del estándar (primer dígito implícito)', () => {
    expect(EAN_PARITY).toEqual([
      'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
      'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'
    ])
  })

  it('codifica un EAN mexicano (prefijo 750) con la paridad del 7', () => {
    const bits = buildBarcode('7501031311309')!.modules.map(m => (m ? '1' : '0')).join('')
    // Guarda + «5» en L (0110001) + «0» en G (0100111): paridad LGLGLG.
    expect(bits.slice(0, 17)).toBe('10101100010100111')
  })

  it('genera 95 módulos con guardas en los extremos y al centro', () => {
    const barcode = buildBarcode('4006381333931')!
    expect(barcode.kind).toBe('ean13')
    expect(barcode.modules).toHaveLength(95)
    const bits = barcode.modules.map(m => (m ? '1' : '0')).join('')
    expect(bits.startsWith('101')).toBe(true)
    expect(bits.endsWith('101')).toBe(true)
    expect(bits.slice(45, 50)).toBe('01010')
  })

  it('un EAN con verificador incorrecto se imprime como Code 128', () => {
    expect(buildBarcode('4006381333932')!.kind).toBe('code128')
  })
})

describe('buildBarcode y barcodeSvg', () => {
  it('ignora espacios alrededor y devuelve null si no hay valor', () => {
    expect(buildBarcode('  ABC  ')!.value).toBe('ABC')
    expect(buildBarcode('   ')).toBeNull()
    expect(buildBarcode(null)).toBeNull()
  })

  it('dibuja una barra por cada serie de módulos negros', () => {
    const barcode = buildBarcode('ABC')!
    const svg = barcodeSvg(barcode, { height: 30, quietZone: 10 })
    const runs = barcode.modules.filter((m, i) => m && !barcode.modules[i - 1]).length
    expect(svg.match(/<rect x=/g)).toHaveLength(runs)
    expect(svg).toContain(`viewBox="0 0 ${barcode.modules.length + 20} 30"`)
  })
})
