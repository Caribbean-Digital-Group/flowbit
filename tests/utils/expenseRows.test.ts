import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  EXPENSE_STATUS_FALLBACK,
  toExpenseRow,
  toExpenseRows,
  toExpenseStatus
} from '../../app/utils/expenseRows'

const baseRow = (overrides: Partial<Tables<'expense'>> = {}): Tables<'expense'> => ({
  id: 'exp-1',
  company_id: 'company-1',
  expense_date: '2026-12-01',
  description: 'Renta de oficina',
  category_id: 'cat-1',
  partner_id: null,
  project_id: null,
  payment_method_id: null,
  amount: 10000,
  tax_amount: 1600,
  currency: 'MXN',
  reference: null,
  notes: null,
  status: 'paid',
  paid_at: '2026-12-02',
  active: true,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  created_by: null,
  updated_by: null,
  ...overrides
})

describe('toExpenseStatus', () => {
  it('conserva los cuatro estados conocidos', () => {
    for (const status of ['draft', 'approved', 'paid', 'cancelled'] as const) {
      expect(toExpenseStatus(status)).toBe(status)
    }
  })

  it('usa borrador ante un valor desconocido, vacío o nulo', () => {
    expect(EXPENSE_STATUS_FALLBACK).toBe('draft')
    expect(toExpenseStatus('refunded')).toBe('draft')
    expect(toExpenseStatus('PAID')).toBe('draft')
    expect(toExpenseStatus('')).toBe('draft')
    expect(toExpenseStatus(null)).toBe('draft')
    expect(toExpenseStatus(undefined)).toBe('draft')
  })
})

describe('toExpenseRow', () => {
  it('no altera las demás columnas', () => {
    const row = baseRow()
    expect(toExpenseRow(row)).toEqual(row)
  })

  it('un estado desconocido no se presenta como pagado', () => {
    const normalized = toExpenseRow(baseRow({ status: 'reimbursed' }))
    expect(normalized.status).toBe('draft')
    expect(normalized.amount).toBe(10000)
    expect(normalized.paid_at).toBe('2026-12-02')
  })

  it('normaliza listas completas', () => {
    const rows = toExpenseRows([baseRow({ id: 'a', status: 'approved' }), baseRow({ id: 'b', status: 'otro' })])
    expect(rows.map(r => [r.id, r.status])).toEqual([['a', 'approved'], ['b', 'draft']])
    expect(toExpenseRows([])).toEqual([])
  })
})
