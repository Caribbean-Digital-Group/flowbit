import { describe, expect, it } from 'vitest'
import {
  NO_SUPPLIER_LABEL,
  applySupplierChoice,
  pickSupplierOption,
  availableQuantity,
  buildRestockSuggestions,
  groupBySupplier,
  restockSeverity,
  suggestedQuantity,
  sumReservedByProduct,
  targetLevel,
  type RestockInput,
  type SupplierOption
} from '../../app/utils/restock'

const product = (overrides: Partial<RestockInput>): RestockInput => ({
  productId: 'p1',
  name: 'Producto',
  sku: null,
  onHand: 0,
  reserved: 0,
  stockMin: 10,
  stockMax: null,
  unitCost: 5,
  supplierId: 's1',
  supplierName: 'Proveedor Uno',
  ...overrides
})

describe('availableQuantity', () => {
  it('resta lo reservado de la existencia', () => {
    expect(availableQuantity(20, 8)).toBe(12)
  })

  it('ignora reservas negativas o nulas', () => {
    expect(availableQuantity(5, -3)).toBe(5)
  })
})

describe('targetLevel', () => {
  it('usa el máximo cuando es mayor que el mínimo', () => {
    expect(targetLevel(10, 50)).toBe(50)
  })

  it('usa el doble del mínimo sin máximo o con máximo inválido', () => {
    expect(targetLevel(10, null)).toBe(20)
    expect(targetLevel(10, 5)).toBe(20)
  })
})

describe('suggestedQuantity', () => {
  it('no sugiere nada sin mínimo', () => {
    expect(suggestedQuantity(0, null, 100)).toBe(0)
    expect(suggestedQuantity(0, 0, 100)).toBe(0)
  })

  it('no sugiere nada si el disponible alcanza el mínimo', () => {
    expect(suggestedQuantity(10, 10, 30)).toBe(0)
  })

  it('repone hasta el máximo', () => {
    expect(suggestedQuantity(4, 10, 30)).toBe(26)
  })

  it('cubre también el faltante cuando el disponible es negativo', () => {
    expect(suggestedQuantity(-5, 10, null)).toBe(25)
  })
})

describe('restockSeverity', () => {
  it('clasifica negativo, agotado y bajo mínimo', () => {
    expect(restockSeverity(-1)).toBe('negative')
    expect(restockSeverity(0)).toBe('out')
    expect(restockSeverity(3)).toBe('low')
  })
})

describe('buildRestockSuggestions', () => {
  it('considera las reservas al decidir si falta producto', () => {
    const [item] = buildRestockSuggestions([product({ onHand: 12, reserved: 5, stockMin: 10 })])
    expect(item).toMatchObject({ available: 7, suggestedQuantity: 13, estimatedCost: 65 })
  })

  it('descarta productos que no requieren compra y ordena por urgencia', () => {
    const result = buildRestockSuggestions([
      product({ productId: 'ok', name: 'Bien surtido', onHand: 50 }),
      product({ productId: 'low', name: 'Bajo', onHand: 3 }),
      product({ productId: 'neg', name: 'Negativo', onHand: -2 }),
      product({ productId: 'out', name: 'Agotado', onHand: 0 })
    ])
    expect(result.map((r) => r.productId)).toEqual(['neg', 'out', 'low'])
  })

  it('valora en cero los productos sin costo', () => {
    const [item] = buildRestockSuggestions([product({ unitCost: null })])
    expect(item?.estimatedCost).toBe(0)
  })
})

describe('groupBySupplier', () => {
  it('agrupa por proveedor y deja al final los productos sin proveedor', () => {
    const suggestions = buildRestockSuggestions([
      product({ productId: 'a', name: 'A', supplierId: 's2', supplierName: 'Zeta' }),
      product({ productId: 'b', name: 'B', supplierId: null, supplierName: null }),
      product({ productId: 'c', name: 'C', supplierId: 's1', supplierName: 'Alfa' }),
      product({ productId: 'd', name: 'D', supplierId: 's1', supplierName: 'Alfa' })
    ])
    const groups = groupBySupplier(suggestions)

    expect(groups.map((g) => g.supplierName)).toEqual(['Alfa', 'Zeta', NO_SUPPLIER_LABEL])
    expect(groups[0]?.items).toHaveLength(2)
    expect(groups[0]?.estimatedTotal).toBe(200)
  })
})

describe('sumReservedByProduct', () => {
  it('suma las reservas de todos los almacenes', () => {
    const totals = sumReservedByProduct([
      { product_id: 'p1', reserved: 2 },
      { product_id: 'p1', reserved: 3.5 },
      { product_id: 'p2', reserved: null },
      { product_id: null, reserved: 9 }
    ])
    expect(totals.get('p1')).toBe(5.5)
    expect(totals.get('p2')).toBe(0)
    expect(totals.size).toBe(2)
  })
})

const option = (overrides: Partial<SupplierOption>): SupplierOption => ({
  supplierId: 's1',
  supplierName: 'Proveedor Uno',
  unitCost: 5,
  leadTimeDays: 3,
  minQuantity: 0,
  preferred: false,
  ...overrides
})

describe('pickSupplierOption', () => {
  it('devuelve null sin opciones', () => {
    expect(pickSupplierOption(undefined)).toBeNull()
    expect(pickSupplierOption([])).toBeNull()
  })

  it('prefiere el marcado como preferido aunque sea más caro', () => {
    const picked = pickSupplierOption([
      option({ supplierId: 'barato', unitCost: 3 }),
      option({ supplierId: 'pref', unitCost: 9, preferred: true })
    ])
    expect(picked?.supplierId).toBe('pref')
  })

  it('sin preferido, elige el de menor costo; los sin costo al final y a igual costo el más rápido', () => {
    expect(
      pickSupplierOption([
        option({ supplierId: 'sin-costo', unitCost: null }),
        option({ supplierId: 'caro', unitCost: 8 }),
        option({ supplierId: 'barato', unitCost: 4 })
      ])?.supplierId
    ).toBe('barato')
    expect(
      pickSupplierOption([
        option({ supplierId: 'lento', unitCost: 4, leadTimeDays: 10 }),
        option({ supplierId: 'rapido', unitCost: 4, leadTimeDays: 2 })
      ])?.supplierId
    ).toBe('rapido')
  })
})

describe('buildRestockSuggestions con varios proveedores', () => {
  it('sin opciones conserva el proveedor habitual (comportamiento anterior)', () => {
    const [s] = buildRestockSuggestions([product({ onHand: 0, stockMin: 10 })])
    expect(s?.supplierId).toBe('s1')
    expect(s?.suggestedQuantity).toBe(20)
    expect(s?.estimatedCost).toBe(100)
  })

  it('aplica el proveedor sugerido con su costo y su entrega', () => {
    const [s] = buildRestockSuggestions([
      product({
        supplierOptions: [
          option({ supplierId: 'a', supplierName: 'A', unitCost: 6 }),
          option({ supplierId: 'b', supplierName: 'B', unitCost: 4, leadTimeDays: 7 })
        ]
      })
    ])
    expect(s?.supplierId).toBe('b')
    expect(s?.unitCost).toBe(4)
    expect(s?.leadTimeDays).toBe(7)
    expect(s?.estimatedCost).toBe(80)
  })

  it('respeta la cantidad mínima del proveedor y usa el costo del producto si el proveedor no tiene', () => {
    const [s] = buildRestockSuggestions([
      product({ supplierOptions: [option({ supplierId: 'a', unitCost: null, minQuantity: 50, preferred: true })] })
    ])
    expect(s?.neededQuantity).toBe(20)
    expect(s?.suggestedQuantity).toBe(50)
    expect(s?.unitCost).toBe(5)
    expect(s?.estimatedCost).toBe(250)
  })

  it('cambiar de proveedor recalcula y regroupa por el elegido', () => {
    const [s] = buildRestockSuggestions([
      product({
        supplierOptions: [
          option({ supplierId: 'a', supplierName: 'A', unitCost: 4 }),
          option({ supplierId: 'b', supplierName: 'B', unitCost: 6, minQuantity: 30 })
        ]
      })
    ])
    const switched = applySupplierChoice(s!, 'b')
    expect(switched.supplierName).toBe('B')
    expect(switched.suggestedQuantity).toBe(30)
    expect(switched.estimatedCost).toBe(180)
    expect(applySupplierChoice(s!, 'desconocido')).toBe(s)
    const groups = groupBySupplier([switched])
    expect(groups.map((g) => g.supplierId)).toEqual(['b'])
  })
})
