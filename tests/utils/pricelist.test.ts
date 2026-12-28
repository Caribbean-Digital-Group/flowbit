import { describe, expect, it } from 'vitest'
import {
  describeSuggestion,
  isPricelistUsable,
  isWithinValidity,
  resolveTierPrice,
  suggestLinePrice,
  validateTierDrafts,
  type PricelistHeader,
  type PricelistTier
} from '../../app/utils/pricelist'

const list = (over: Partial<PricelistHeader> = {}): PricelistHeader => ({
  id: 'pl-1',
  name: 'Mayoreo',
  is_active: true,
  is_default: false,
  start_date: null,
  end_date: null,
  ...over
})

const tier = (over: Partial<PricelistTier> = {}): PricelistTier => ({
  product_id: 'p-1',
  price: 100,
  min_quantity: 1,
  discount_percent: 0,
  start_date: null,
  end_date: null,
  ...over
})

const TODAY = '2026-12-14'

describe('isWithinValidity', () => {
  it('sin extremos siempre es vigente', () => {
    expect(isWithinValidity(TODAY, null, null)).toBe(true)
  })
  it('respeta inicio y fin inclusivos', () => {
    expect(isWithinValidity('2026-12-01', '2026-12-01', '2026-12-31')).toBe(true)
    expect(isWithinValidity('2026-12-31', '2026-12-01', '2026-12-31')).toBe(true)
    expect(isWithinValidity('2026-11-30', '2026-12-01', null)).toBe(false)
    expect(isWithinValidity('2027-01-01', null, '2026-12-31')).toBe(false)
  })
})

describe('isPricelistUsable', () => {
  it('descarta listas archivadas o fuera de vigencia', () => {
    expect(isPricelistUsable(list(), TODAY)).toBe(true)
    expect(isPricelistUsable(list({ is_active: false }), TODAY)).toBe(false)
    expect(isPricelistUsable(list({ end_date: '2026-01-01' }), TODAY)).toBe(false)
    expect(isPricelistUsable(null, TODAY)).toBe(false)
  })
})

describe('resolveTierPrice', () => {
  const tiers = [
    tier({ min_quantity: 1, price: 100 }),
    tier({ min_quantity: 10, price: 90 }),
    tier({ min_quantity: 50, price: 80, discount_percent: 5 }),
    tier({ product_id: 'p-2', min_quantity: 1, price: 10 })
  ]

  it('aplica el escalón más alto que no supera la cantidad', () => {
    expect(resolveTierPrice(tiers, 'p-1', 1, TODAY)?.unitPrice).toBe(100)
    expect(resolveTierPrice(tiers, 'p-1', 9.5, TODAY)?.unitPrice).toBe(100)
    expect(resolveTierPrice(tiers, 'p-1', 10, TODAY)?.unitPrice).toBe(90)
    expect(resolveTierPrice(tiers, 'p-1', 200, TODAY)).toEqual({ unitPrice: 80, discountPercent: 5, minQuantity: 50 })
  })

  it('devuelve null si el producto no está en la lista', () => {
    expect(resolveTierPrice(tiers, 'p-3', 5, TODAY)).toBeNull()
  })

  it('devuelve null si la cantidad no alcanza el primer escalón', () => {
    expect(resolveTierPrice([tier({ min_quantity: 12 })], 'p-1', 6, TODAY)).toBeNull()
  })

  it('ignora partidas fuera de vigencia', () => {
    const promo = [tier({ price: 100 }), tier({ min_quantity: 5, price: 70, end_date: '2026-11-30' })]
    expect(resolveTierPrice(promo, 'p-1', 10, TODAY)?.unitPrice).toBe(100)
  })

  it('trata cantidades inválidas como 1 y min_quantity nula como 1', () => {
    expect(resolveTierPrice([tier({ min_quantity: null, price: 42 })], 'p-1', Number.NaN, TODAY)?.unitPrice).toBe(42)
  })

  it('limita el descuento a 0–100 y el precio a no negativo', () => {
    const r = resolveTierPrice([tier({ price: -5, discount_percent: 150 })], 'p-1', 1, TODAY)
    expect(r).toEqual({ unitPrice: 0, discountPercent: 100, minQuantity: 1 })
  })
})

describe('suggestLinePrice', () => {
  const partnerList = list({ id: 'vip', name: 'VIP' })
  const defaultList = list({ id: 'gen', name: 'General', is_default: true })

  it('usa la lista del cliente cuando tiene el producto', () => {
    const s = suggestLinePrice({
      productId: 'p-1', quantity: 3, date: TODAY,
      partnerList, partnerTiers: [tier({ price: 85 })],
      defaultList, defaultTiers: [tier({ price: 95 })]
    })
    expect(s).toMatchObject({ unitPrice: 85, source: 'partner', pricelistName: 'VIP' })
  })

  it('si la lista del cliente no tiene el producto, prueba la predeterminada', () => {
    const s = suggestLinePrice({
      productId: 'p-1', quantity: 3, date: TODAY,
      partnerList, partnerTiers: [tier({ product_id: 'otro' })],
      defaultList, defaultTiers: [tier({ price: 95 })]
    })
    expect(s).toMatchObject({ unitPrice: 95, source: 'default', pricelistId: 'gen' })
  })

  it('devuelve null para usar el precio base si ninguna lista tiene el producto', () => {
    expect(suggestLinePrice({ productId: 'p-1', quantity: 1, date: TODAY, partnerList, partnerTiers: [] })).toBeNull()
    expect(suggestLinePrice({ productId: 'p-1', quantity: 1, date: TODAY })).toBeNull()
  })

  it('no consulta la predeterminada dos veces si es la misma del cliente', () => {
    const s = suggestLinePrice({
      productId: 'p-1', quantity: 1, date: TODAY,
      partnerList: defaultList, partnerTiers: [tier({ price: 77 })],
      defaultList, defaultTiers: [tier({ price: 77 })]
    })
    expect(s?.source).toBe('partner')
  })
})

describe('describeSuggestion', () => {
  it('explica origen, escalón y descuento', () => {
    expect(describeSuggestion({
      unitPrice: 80, discountPercent: 5, minQuantity: 50,
      pricelistId: 'x', pricelistName: 'Mayoreo', source: 'partner'
    })).toBe('Precio de la lista del cliente «Mayoreo» · desde 50 pzas · 5% desc.')
    expect(describeSuggestion({
      unitPrice: 80, discountPercent: 0, minQuantity: 1,
      pricelistId: 'x', pricelistName: 'General', source: 'default'
    })).toBe('Precio de la lista predeterminada «General»')
  })
})

describe('validateTierDrafts', () => {
  const draft = { product_id: 'p-1', min_quantity: 1, price: 10, discount_percent: 0, start_date: '', end_date: '' }

  it('acepta partidas válidas', () => {
    expect(validateTierDrafts([draft, { ...draft, min_quantity: 10, price: 9 }])).toEqual([])
  })

  it('reporta producto vacío, cantidades, precios, descuentos y fechas inválidas', () => {
    const errors = validateTierDrafts([
      { ...draft, product_id: '' },
      { ...draft, min_quantity: 0 },
      { ...draft, product_id: 'p-2', price: -1 },
      { ...draft, product_id: 'p-3', discount_percent: 120 },
      { ...draft, product_id: 'p-4', start_date: '2026-12-10', end_date: '2026-12-01' }
    ])
    expect(errors).toHaveLength(5)
  })

  it('detecta escalones duplicados del mismo producto', () => {
    expect(validateTierDrafts([draft, { ...draft }])).toEqual([
      'Renglón 2: el producto ya tiene un escalón con esa cantidad mínima.'
    ])
  })
})
