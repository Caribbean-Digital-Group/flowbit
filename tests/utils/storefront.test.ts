import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  toStorefrontBenefits,
  toStorefrontCouponRow,
  toStorefrontDiscountType,
  toStorefrontSettingsRow
} from '../../app/utils/storefront'

describe('toStorefrontDiscountType', () => {
  it('conserva los valores conocidos', () => {
    expect(toStorefrontDiscountType('percent')).toBe('percent')
    expect(toStorefrontDiscountType('fixed')).toBe('fixed')
  })

  it('usa porcentaje para valores desconocidos o vacíos', () => {
    expect(toStorefrontDiscountType('amount')).toBe('percent')
    expect(toStorefrontDiscountType('')).toBe('percent')
    expect(toStorefrontDiscountType(null)).toBe('percent')
    expect(toStorefrontDiscountType(undefined)).toBe('percent')
  })
})

describe('toStorefrontBenefits', () => {
  it('retorna null si no hay una lista', () => {
    expect(toStorefrontBenefits(null)).toBeNull()
    expect(toStorefrontBenefits('envío gratis')).toBeNull()
    expect(toStorefrontBenefits({ icon: 'star' })).toBeNull()
    expect(toStorefrontBenefits([])).toBeNull()
  })

  it('conserva los beneficios bien formados', () => {
    const benefits = [{ icon: 'truck', title: 'Envío', text: 'En 2 a 4 días' }]
    expect(toStorefrontBenefits(benefits)).toEqual(benefits)
  })

  it('descarta elementos que no son objetos y completa campos ausentes', () => {
    expect(toStorefrontBenefits([
      'texto suelto',
      null,
      ['anidado'],
      { icon: 'star', title: 42 },
      { title: 'Garantía', text: '30 días', extra: true }
    ])).toEqual([
      { icon: 'star', title: '', text: '' },
      { icon: '', title: 'Garantía', text: '30 días' }
    ])
  })

  it('retorna null si ningún elemento es utilizable', () => {
    expect(toStorefrontBenefits([1, 'a', null])).toBeNull()
  })
})

describe('filas normalizadas', () => {
  it('toStorefrontCouponRow estrecha el tipo de descuento sin tocar el resto', () => {
    const row = {
      id: 'c1',
      company_id: 'co1',
      code: 'BIENVENIDA',
      description: null,
      discount_type: 'otro',
      discount_value: 10,
      min_purchase: null,
      usage_limit: null,
      usage_count: 0,
      starts_at: null,
      expires_at: null,
      active: true,
      created_at: null,
      updated_at: null,
      created_by: null,
      updated_by: null
    } satisfies Tables<'storefront_coupon'>

    expect(toStorefrontCouponRow(row)).toEqual({ ...row, discount_type: 'percent' })
  })

  it('toStorefrontSettingsRow normaliza los beneficios', () => {
    const row = { id: 's1', benefits: [{ icon: 'star' }] } as unknown as Tables<'storefront_settings'>
    expect(toStorefrontSettingsRow(row).benefits).toEqual([{ icon: 'star', title: '', text: '' }])
    expect(toStorefrontSettingsRow({ ...row, benefits: null }).benefits).toBeNull()
  })
})
