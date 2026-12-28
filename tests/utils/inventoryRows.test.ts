import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  STOCK_ORIGIN_FALLBACK,
  deriveStockStatus,
  isStockStatus,
  toProductStockView,
  toProductStockViews,
  toStockMoveView
} from '../../app/utils/inventoryRows'

const stockRow = (overrides: Partial<Tables<'v_product_stock'>> = {}): Tables<'v_product_stock'> => ({
  active: true,
  barcode: null,
  category_id: null,
  category_name: null,
  company_id: 'c1',
  cost_price: 10,
  created_at: null,
  id: 'p1',
  is_stockable: true,
  last_move_at: null,
  name: 'Tornillo',
  product_type: null,
  retail_value: 150,
  sale_price: 15,
  sku: 'T-1',
  status: null,
  stock_max: null,
  stock_min: 5,
  stock_quantity: 10,
  stock_status: 'ok',
  stock_value: 100,
  suggested_restock: 0,
  tracking: null,
  unit_cost: 10,
  updated_at: null,
  ...overrides
})

const moveRow = (overrides: Partial<Tables<'v_stock_moves'>> = {}): Tables<'v_stock_moves'> => ({
  avg_cost_after: 10,
  balance_after: 7,
  company_id: 'c1',
  created_at: '2026-12-01T10:00:00Z',
  created_by: null,
  id: 'm1',
  lot_name: null,
  move_type: 'out',
  notes: null,
  occurred_at: '2026-12-01T09:00:00Z',
  order_id: null,
  order_name: null,
  order_type: null,
  origin: 'sale',
  picking_id: null,
  picking_line_id: null,
  picking_name: null,
  picking_type: null,
  product_id: 'p1',
  product_name: 'Tornillo',
  product_sku: 'T-1',
  product_uom_id: null,
  quantity: 3,
  reference: null,
  serial_number: null,
  signed_quantity: -3,
  total_cost: 30,
  unit_cost: 10,
  warehouse_code: null,
  warehouse_id: null,
  warehouse_name: null,
  ...overrides
})

describe('deriveStockStatus', () => {
  it('sigue la misma prioridad que la vista: negativo > agotado > bajo mínimo > correcto', () => {
    expect(deriveStockStatus(-1, 5)).toBe('negative')
    expect(deriveStockStatus(0, 5)).toBe('out')
    expect(deriveStockStatus(5, 5)).toBe('low')
    expect(deriveStockStatus(6, 5)).toBe('ok')
  })

  it('sin mínimo capturado nunca marca «bajo mínimo»', () => {
    expect(deriveStockStatus(1, 0)).toBe('ok')
  })
})

describe('isStockStatus', () => {
  it('acepta solo los cuatro estados del semáforo', () => {
    expect(isStockStatus('low')).toBe(true)
    expect(isStockStatus('critical')).toBe(false)
    expect(isStockStatus(null)).toBe(false)
  })
})

describe('toProductStockView', () => {
  it('conserva una fila completa tal cual', () => {
    const view = toProductStockView(stockRow())
    expect(view.stock_quantity).toBe(10)
    expect(view.stock_status).toBe('ok')
    expect(view.name).toBe('Tornillo')
  })

  it('convierte los importes nulos en 0 para que la valoración sume bien', () => {
    const view = toProductStockView(stockRow({ stock_value: null, unit_cost: null, retail_value: null }))
    expect(view.stock_value).toBe(0)
    expect(view.unit_cost).toBe(0)
    expect(view.retail_value).toBe(0)
  })

  it('recalcula el semáforo si la base devuelve un estado desconocido', () => {
    const view = toProductStockView(stockRow({ stock_status: 'critical', stock_quantity: 2, stock_min: 5 }))
    expect(view.stock_status).toBe('low')
  })

  it('recalcula el semáforo si llega nulo, con la existencia nula como 0', () => {
    const view = toProductStockView(stockRow({ stock_status: null, stock_quantity: null }))
    expect(view.stock_quantity).toBe(0)
    expect(view.stock_status).toBe('out')
  })

  it('mantiene el máximo nulo: significa «sin máximo», no cero', () => {
    expect(toProductStockView(stockRow()).stock_max).toBeNull()
  })

  it('normaliza listas completas', () => {
    expect(toProductStockViews([stockRow(), stockRow({ id: 'p2' })]).map(v => v.id)).toEqual(['p1', 'p2'])
  })
})

describe('toStockMoveView', () => {
  it('conserva un asiento completo', () => {
    const view = toStockMoveView(moveRow())
    expect(view.origin).toBe('sale')
    expect(view.signed_quantity).toBe(-3)
    expect(view.occurred_at).toBe('2026-12-01T09:00:00Z')
  })

  it('deduce el tipo por el signo y usa un origen neutral si faltan', () => {
    const view = toStockMoveView(moveRow({ move_type: null, origin: null, signed_quantity: 4 }))
    expect(view.move_type).toBe('in')
    expect(view.origin).toBe(STOCK_ORIGIN_FALLBACK)
  })

  it('usa la fecha de captura si falta la fecha del movimiento', () => {
    expect(toStockMoveView(moveRow({ occurred_at: null })).occurred_at).toBe('2026-12-01T10:00:00Z')
  })
})
