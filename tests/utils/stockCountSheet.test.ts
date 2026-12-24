import { describe, expect, it } from 'vitest'
import {
  buildCountSheetHtml,
  buildDifferenceCsvRows,
  buildDifferenceReportHtml,
  buildDifferenceRows,
  type CountSheetHeader,
  type CountSheetLine
} from '../../app/utils/stockCountSheet'

const XSS = '<img src=x onerror=alert(1)>'

const header = (overrides: Partial<CountSheetHeader> = {}): CountSheetHeader => ({
  reference: 'CNT-00001',
  status: 'in_progress',
  warehouseName: 'Almacén central',
  categoryName: null,
  companyName: 'Ferretería Sol',
  startedAt: '2026-12-10T15:00:00Z',
  appliedAt: null,
  notes: null,
  ...overrides
})

const line = (overrides: Partial<CountSheetLine> = {}): CountSheetLine => ({
  name: 'Martillo',
  sku: 'MAR-01',
  barcode: '7501234567890',
  expectedQuantity: 10,
  countedQuantity: null,
  unitCost: 100,
  adjustedQuantity: null,
  ...overrides
})

const printedAt = new Date(2026, 11, 13, 10, 0)

describe('buildCountSheetHtml', () => {
  it('lista los productos ordenados por nombre, sin la existencia esperada', () => {
    const html = buildCountSheetHtml(header(), [
      line({ name: 'Tornillo', expectedQuantity: 4321 }),
      line({ name: 'árbol de levas', expectedQuantity: 1234 })
    ], { printedAt })

    expect(html).toContain('Hoja de conteo CNT-00001')
    expect(html).toContain('conteo a ciegas')
    expect(html).not.toContain('Esperado')
    expect(html).not.toContain('4,321')
    expect(html.indexOf('árbol de levas')).toBeLessThan(html.indexOf('Tornillo'))
    expect(html).toContain('2 productos')
  })

  it('muestra la existencia esperada solo si se pide', () => {
    const html = buildCountSheetHtml(header(), [line({ expectedQuantity: 4321 })], { showExpected: true, printedAt })
    expect(html).toContain('Esperado')
    expect(html).toContain('4,321')
    expect(html).not.toContain('conteo a ciegas')
  })

  it('escapa los textos capturados por usuarios', () => {
    const html = buildCountSheetHtml(
      header({ warehouseName: XSS, notes: XSS, reference: XSS, companyName: XSS }),
      [line({ name: XSS, sku: XSS, barcode: XSS })],
      { printedAt }
    )
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('indica cuando el conteo no tiene productos', () => {
    expect(buildCountSheetHtml(header(), [], { printedAt })).toContain('El conteo no tiene productos.')
  })
})

describe('buildDifferenceRows', () => {
  it('incluye solo sobrantes y faltantes, ordenados por valor absoluto', () => {
    const rows = buildDifferenceRows([
      line({ name: 'Cuadra', countedQuantity: 10 }),
      line({ name: 'Sin contar', countedQuantity: null }),
      line({ name: 'Sobra poco', countedQuantity: 11, unitCost: 5 }),
      line({ name: 'Falta mucho', countedQuantity: 7, unitCost: 100 })
    ])

    expect(rows.map((r) => r.name)).toEqual(['Falta mucho', 'Sobra poco'])
    expect(rows[0]).toMatchObject({ expected: 10, counted: 7, difference: -3, differenceValue: -300 })
    expect(rows[1]).toMatchObject({ difference: 1, differenceValue: 5 })
  })
})

describe('buildDifferenceReportHtml', () => {
  it('resume sobrantes, faltantes, efecto neto y productos sin contar', () => {
    const html = buildDifferenceReportHtml(header(), [
      line({ name: 'Martillo', countedQuantity: 7 }),
      line({ name: 'Pinzas', countedQuantity: 12, unitCost: 50 }),
      line({ name: 'Llave', countedQuantity: null })
    ], { printedAt })

    expect(html).toContain('Reporte de diferencias CNT-00001')
    expect(html).toContain('2 de 3')
    expect(html).toContain('-$300.00')
    expect(html).toContain('$100.00')
    expect(html).toContain('2 productos con diferencia')
    expect(html).toContain('1 producto quedó sin contar')
    expect(html).not.toContain('Ajuste aplicado')
  })

  it('muestra el ajuste registrado cuando el conteo ya se aplicó', () => {
    const html = buildDifferenceReportHtml(
      header({ status: 'applied', appliedAt: '2026-12-11T15:00:00Z' }),
      [line({ countedQuantity: 7, adjustedQuantity: -2 })],
      { printedAt }
    )
    expect(html).toContain('Ajuste aplicado')
    expect(html).toContain('>-2<')
    expect(html).toContain('Aplicado')
  })

  it('avisa cuando todo cuadra', () => {
    const html = buildDifferenceReportHtml(header(), [line({ countedQuantity: 10 })], { printedAt })
    expect(html).toContain('Sin diferencias')
  })
})

describe('buildDifferenceCsvRows', () => {
  it('devuelve una fila por diferencia con el ajuste aplicado', () => {
    expect(buildDifferenceCsvRows([
      line({ countedQuantity: 12, adjustedQuantity: 2 }),
      line({ name: 'Cuadra', countedQuantity: 10 })
    ])).toEqual([['Martillo', 'MAR-01', 10, 12, 2, 200, 2]])
  })
})
