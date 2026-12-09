import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  parseApplyStockCountResult,
  STOCK_COUNT_STATUS_FALLBACK,
  toStockCountRow,
  toStockCountStatus
} from '../../app/utils/stockCountRows'

const row = (status: string): Tables<'stock_count'> => ({
  id: 'c1',
  company_id: 'co1',
  reference: 'CNT-0001',
  warehouse_id: 'w1',
  category_id: null,
  status,
  notes: null,
  started_at: '2026-12-01T10:00:00Z',
  applied_at: null,
  applied_by: null,
  cancelled_at: null,
  active: true,
  created_at: null,
  updated_at: null,
  created_by: null,
  updated_by: null
})

describe('toStockCountStatus / toStockCountRow', () => {
  it('conserva los estados conocidos', () => {
    for (const status of ['in_progress', 'applied', 'cancelled'] as const) {
      expect(toStockCountStatus(status)).toBe(status)
      expect(toStockCountRow(row(status)).status).toBe(status)
    }
  })

  it('un estado desconocido queda como cancelado (solo lectura)', () => {
    expect(STOCK_COUNT_STATUS_FALLBACK).toBe('cancelled')
    expect(toStockCountStatus('reviewing')).toBe('cancelled')
    expect(toStockCountStatus(null)).toBe('cancelled')
  })

  it('no altera el resto de la fila', () => {
    const normalized = toStockCountRow(row('applied'))
    expect(normalized.reference).toBe('CNT-0001')
    expect(normalized.warehouse_id).toBe('w1')
  })
})

describe('parseApplyStockCountResult', () => {
  it('lee la respuesta del RPC (números como texto incluidos)', () => {
    expect(parseApplyStockCountResult({
      status: 'applied',
      reference: 'CNT-0001',
      adjusted_lines: 3,
      skipped_lines: 1,
      clamped_lines: 0,
      adjustment_value: '-125.50'
    })).toEqual({
      status: 'applied',
      reference: 'CNT-0001',
      adjusted_lines: 3,
      skipped_lines: 1,
      clamped_lines: 0,
      adjustment_value: -125.5
    })
  })

  it('rechaza respuestas incompletas o de otra forma', () => {
    expect(parseApplyStockCountResult(null)).toBeNull()
    expect(parseApplyStockCountResult([])).toBeNull()
    expect(parseApplyStockCountResult({ status: 'error', reference: 'x' })).toBeNull()
    expect(parseApplyStockCountResult({ status: 'applied', reference: 'x', adjusted_lines: 'abc', skipped_lines: 0, clamped_lines: 0, adjustment_value: 0 })).toBeNull()
  })
})
