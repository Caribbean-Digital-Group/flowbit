import { describe, expect, it } from 'vitest'
import {
  budgetLevel,
  budgetMonthKey,
  budgetThresholdReached,
  budgetUsage,
  buildBudgetAlerts,
  copyBudgetMonth,
  previousBudgetMonth,
  sumBudgetsInRange
} from '../../app/utils/expenses'

describe('budgetUsage / budgetLevel', () => {
  it('sin presupuesto no hay porcentaje ni nivel', () => {
    expect(budgetUsage(500, 0)).toBeNull()
    expect(budgetLevel(500, 0)).toBe('none')
    expect(budgetThresholdReached(500, 0)).toBeNull()
  })

  it('calcula el porcentaje con un decimal', () => {
    expect(budgetUsage(333, 1000)).toBe(33.3)
    expect(budgetUsage(0, 1000)).toBe(0)
  })

  it('clasifica por umbrales 80 % y 100 %', () => {
    expect(budgetLevel(799.99, 1000)).toBe('ok')
    expect(budgetLevel(800, 1000)).toBe('warning')
    expect(budgetLevel(999, 1000)).toBe('warning')
    expect(budgetLevel(1000, 1000)).toBe('over')
    expect(budgetLevel(1500, 1000)).toBe('over')
  })

  it('devuelve el mayor umbral alcanzado', () => {
    expect(budgetThresholdReached(500, 1000)).toBeNull()
    expect(budgetThresholdReached(850, 1000)).toBe(80)
    expect(budgetThresholdReached(1200, 1000)).toBe(100)
  })
})

describe('meses', () => {
  it('arma la llave YYYY-MM', () => {
    expect(budgetMonthKey(2026, 3)).toBe('2026-03')
  })

  it('el mes anterior de enero es diciembre del año previo', () => {
    expect(previousBudgetMonth(2026, 1)).toEqual({ year: 2025, month: 12 })
    expect(previousBudgetMonth(2026, 7)).toEqual({ year: 2026, month: 6 })
  })
})

describe('copyBudgetMonth', () => {
  it('copia solo el mes de origen y omite los montos en 0', () => {
    const copied = copyBudgetMonth(
      [
        { categoryId: 'ads', year: 2026, month: 11, amount: 1000 },
        { categoryId: 'rent', year: 2026, month: 11, amount: 0 },
        { categoryId: 'rent', year: 2026, month: 10, amount: 9000 }
      ],
      { year: 2026, month: 11 },
      { year: 2026, month: 12 }
    )
    expect(copied).toEqual([{ categoryId: 'ads', year: 2026, month: 12, amount: 1000 }])
  })

  it('cruza el cambio de año', () => {
    const copied = copyBudgetMonth(
      [{ categoryId: 'ads', year: 2025, month: 12, amount: 50 }],
      previousBudgetMonth(2026, 1),
      { year: 2026, month: 1 }
    )
    expect(copied).toEqual([{ categoryId: 'ads', year: 2026, month: 1, amount: 50 }])
  })
})

describe('sumBudgetsInRange', () => {
  it('suma por categoría solo los meses del rango', () => {
    const totals = sumBudgetsInRange(
      [
        { categoryId: 'ads', year: 2026, month: 1, amount: 100.1 },
        { categoryId: 'ads', year: 2026, month: 2, amount: 100.2 },
        { categoryId: 'ads', year: 2026, month: 4, amount: 999 },
        { categoryId: 'rent', year: 2025, month: 12, amount: 999 },
        { categoryId: 'rent', year: 2026, month: 3, amount: 5000 }
      ],
      '2026-01',
      '2026-03'
    )
    expect(totals).toEqual({ ads: 200.3, rent: 5000 })
  })
})

describe('buildBudgetAlerts', () => {
  it('avisa una vez por categoría con el mayor umbral, de mayor a menor avance', () => {
    const alerts = buildBudgetAlerts([
      { categoryId: 'a', categoryName: 'Publicidad', budget: 1000, spent: 850 },
      { categoryId: 'b', categoryName: 'Renta', budget: 1000, spent: 1200 },
      { categoryId: 'c', categoryName: 'Papelería', budget: 1000, spent: 100 },
      { categoryId: 'd', categoryName: 'Sin tope', budget: 0, spent: 5000 }
    ])
    expect(alerts.map(a => [a.categoryName, a.threshold, a.usage])).toEqual([
      ['Renta', 100, 120],
      ['Publicidad', 80, 85]
    ])
  })

  it('sin presupuestos no hay avisos', () => {
    expect(buildBudgetAlerts([])).toEqual([])
  })
})
