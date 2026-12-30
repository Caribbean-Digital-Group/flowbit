import { describe, expect, it } from 'vitest'
import { buildSalesTargetProgress, countBusinessDays, parseTargetAmount } from '../../app/utils/salesTargets'

// Noviembre de 2026: empieza en domingo y tiene 21 días de lunes a viernes.
const november = (today: string) => ({ year: 2026, month: 11, today })

describe('countBusinessDays', () => {
  it('cuenta de lunes a viernes, con el inicio y sin el final', () => {
    expect(countBusinessDays('2026-11-01', '2026-12-01')).toBe(21)
    expect(countBusinessDays('2026-11-27', '2026-11-30')).toBe(1)
    expect(countBusinessDays('2026-11-28', '2026-11-30')).toBe(0)
  })
  it('cruza el fin de año', () => {
    expect(countBusinessDays('2026-12-31', '2027-01-02')).toBe(2)
  })
})

describe('buildSalesTargetProgress', () => {
  it('calcula lo que falta y el ritmo por día hábil, con hoy incluido', () => {
    // El 16 es lunes: van 10 días hábiles de 21 y quedan 11.
    const progress = buildSalesTargetProgress({ target: 21000, sold: 10000 }, november('2026-11-16'))
    expect(progress).toMatchObject({ status: 'on_track', remaining: 11000, daysLeft: 11, neededPerDay: 1000 })
    expect(progress.percent).toBeCloseTo(47.62, 2)
  })
  it('avisa si va por debajo del ritmo', () => {
    expect(buildSalesTargetProgress({ target: 21000, sold: 9999 }, november('2026-11-16')).status).toBe('behind')
  })
  it('no marca atraso el primer día', () => {
    expect(buildSalesTargetProgress({ target: 21000, sold: 0 }, november('2026-11-01')).status).toBe('on_track')
  })
  it('una meta cumplida o superada ya no pide ritmo', () => {
    expect(buildSalesTargetProgress({ target: 100, sold: 150 }, november('2026-11-16')))
      .toMatchObject({ status: 'reached', percent: 150, remaining: 0, neededPerDay: null })
  })
  it('un mes cerrado queda cumplido o no cumplido; uno futuro empieza en ritmo', () => {
    expect(buildSalesTargetProgress({ target: 100, sold: 99 }, november('2026-12-01')))
      .toMatchObject({ status: 'missed', daysLeft: 0, neededPerDay: null })
    expect(buildSalesTargetProgress({ target: 2100, sold: 0 }, november('2026-10-15')))
      .toMatchObject({ status: 'on_track', daysLeft: 21, neededPerDay: 100 })
  })
  it('en el último fin de semana no divide entre cero', () => {
    expect(buildSalesTargetProgress({ target: 100, sold: 50 }, { year: 2026, month: 10, today: '2026-10-31' }))
      .toMatchObject({ status: 'behind', daysLeft: 0, neededPerDay: null })
  })
  it('sin meta no hay porcentaje, y un mes con más reembolsos que cobros sale negativo', () => {
    expect(buildSalesTargetProgress({ target: 0, sold: 500 }, november('2026-11-16'))).toMatchObject({ status: 'none', percent: null })
    expect(buildSalesTargetProgress({ target: 100, sold: -50 }, november('2026-11-16'))).toMatchObject({ percent: -50, remaining: 150 })
  })
})

describe('parseTargetAmount', () => {
  it('acepta montos con formato y descarta lo que no es una meta', () => {
    expect(parseTargetAmount('$12,500.505')).toBe(12500.51)
    expect(parseTargetAmount('')).toBe(0)
    expect(parseTargetAmount(undefined)).toBe(0)
    expect(parseTargetAmount('-5')).toBe(0)
    expect(parseTargetAmount('abc')).toBe(0)
  })
})
