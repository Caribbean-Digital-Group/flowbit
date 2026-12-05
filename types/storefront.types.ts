import type { Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Alias de dominio de la tienda en línea sobre los tipos generados
 * (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia una tabla del storefront, corre `npm run db:types` y
 * TypeScript marcará los usos que haya que ajustar.
 *
 * Solo se estrechan dos columnas que la base guarda como texto libre o JSON.
 * Sus valores se normalizan al leerlos con `toStorefrontDiscountType()` y
 * `toStorefrontBenefits()` (`app/utils/storefront.ts`).
 */

/** Tipo de descuento de un cupón. La base guarda `storefront_coupon.discount_type` como `text`. */
export type StorefrontDiscountType = 'percent' | 'fixed'

/**
 * Beneficio editable que se muestra en la portada de la tienda.
 * La base guarda la lista en `storefront_settings.benefits` (`jsonb`).
 */
export type StorefrontBenefit = {
  icon: string
  title: string
  text: string
}

export type StorefrontSettingsRow = Omit<Tables<'storefront_settings'>, 'benefits'> & {
  benefits: StorefrontBenefit[] | null
}
export type StorefrontSettingsUpdate = TablesUpdate<'storefront_settings'>

export type StorefrontShippingMethodRow = Tables<'storefront_shipping_method'>
export type StorefrontShippingMethodInsert = TablesInsert<'storefront_shipping_method'>
export type StorefrontShippingMethodUpdate = TablesUpdate<'storefront_shipping_method'>

export type StorefrontCouponRow = Omit<Tables<'storefront_coupon'>, 'discount_type'> & {
  discount_type: StorefrontDiscountType
}
export type StorefrontCouponInsert = TablesInsert<'storefront_coupon'>
export type StorefrontCouponUpdate = TablesUpdate<'storefront_coupon'>
