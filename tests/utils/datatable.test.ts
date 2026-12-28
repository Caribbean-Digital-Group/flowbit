import { describe, expect, it } from 'vitest'
import { cellCsv, cellNumber, cellText, compareCells, getCellValue } from '../../app/utils/datatable'

describe('getCellValue', () => {
  it('lee claves simples y anidadas', () => {
    const row = { name: 'Ana', partner: { city: { name: 'Mérida' } } }
    expect(getCellValue(row, 'name')).toBe('Ana')
    expect(getCellValue(row, 'partner.city.name')).toBe('Mérida')
  })

  it('devuelve undefined si falta un tramo o el valor intermedio no es objeto', () => {
    expect(getCellValue({ partner: null }, 'partner.name')).toBeUndefined()
    expect(getCellValue({ name: 'Ana' }, 'name.length')).toBeUndefined()
    expect(getCellValue({}, 'missing')).toBeUndefined()
  })
})

describe('cellText', () => {
  it('convierte a texto sin mostrar null ni undefined', () => {
    expect(cellText(null)).toBe('')
    expect(cellText(undefined)).toBe('')
    expect(cellText('hola')).toBe('hola')
    expect(cellText(12.5)).toBe('12.5')
    expect(cellText(false)).toBe('false')
    expect(cellText(0)).toBe('0')
  })
})

describe('cellNumber', () => {
  it('acepta números y textos numéricos; lo demás cuenta como 0', () => {
    expect(cellNumber(42)).toBe(42)
    expect(cellNumber('15.75')).toBe(15.75)
    expect(cellNumber('')).toBe(0)
    expect(cellNumber('abc')).toBe(0)
    expect(cellNumber(null)).toBe(0)
    expect(cellNumber(Number.NaN)).toBe(0)
  })
})

describe('compareCells', () => {
  it('pone los vacíos primero en orden ascendente', () => {
    expect(compareCells(null, undefined)).toBe(0)
    expect(compareCells(null, 'a')).toBeLessThan(0)
    expect(compareCells('a', undefined)).toBeGreaterThan(0)
  })

  it('compara números como números y el resto como texto', () => {
    expect(compareCells(2, 10)).toBeLessThan(0)
    expect(compareCells('b', 'a')).toBeGreaterThan(0)
    expect(compareCells('ñandú', 'oso')).toBeLessThan(0)
  })

  it('ordena una lista mixta de forma estable', () => {
    const values: unknown[] = ['Carlos', null, 'ana', 'Beto']
    expect([...values].sort(compareCells)).toEqual([null, 'ana', 'Beto', 'Carlos'])
  })
})

describe('cellCsv', () => {
  it('deja pasar los tipos que downloadCsv sabe escapar', () => {
    const date = new Date('2026-12-19T00:00:00Z')
    expect(cellCsv('x')).toBe('x')
    expect(cellCsv(3)).toBe(3)
    expect(cellCsv(date)).toBe(date)
    expect(cellCsv(null)).toBeNull()
  })

  it('convierte funciones, símbolos y bigint a texto', () => {
    expect(typeof cellCsv(() => 1)).toBe('string')
    expect(typeof cellCsv(Symbol('s'))).toBe('string')
    expect(cellCsv(10n)).toBe('10')
  })
})
