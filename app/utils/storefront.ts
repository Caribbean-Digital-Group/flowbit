/**
 * Utilidades puras del storefront público.
 */

import type { Tables } from '~/types/database.types'
import type {
  StorefrontBenefit,
  StorefrontCouponRow,
  StorefrontDiscountType,
  StorefrontSettingsRow
} from '~/types/storefront.types'

/**
 * Normaliza `storefront_coupon.discount_type` (texto libre en la base).
 * Cualquier valor que no sea `fixed` se trata como porcentaje, que es el
 * valor por defecto de la columna.
 */
export const toStorefrontDiscountType = (value: string | null | undefined): StorefrontDiscountType =>
  value === 'fixed' ? 'fixed' : 'percent'

/**
 * Normaliza `storefront_settings.benefits` (`jsonb`) a una lista de beneficios.
 * Descarta los elementos que no son objetos y convierte a texto los campos
 * ausentes. Retorna null si no hay una lista utilizable.
 */
export const toStorefrontBenefits = (value: unknown): StorefrontBenefit[] | null => {
  if (!Array.isArray(value)) return null
  const benefits = value
    .filter((item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null && !Array.isArray(item))
    .map(item => ({
      icon: typeof item.icon === 'string' ? item.icon : '',
      title: typeof item.title === 'string' ? item.title : '',
      text: typeof item.text === 'string' ? item.text : ''
    }))
  return benefits.length ? benefits : null
}

/** Fila de cupón tal como la usa el panel, con el tipo de descuento normalizado. */
export const toStorefrontCouponRow = (row: Tables<'storefront_coupon'>): StorefrontCouponRow => ({
  ...row,
  discount_type: toStorefrontDiscountType(row.discount_type)
})

/** Ajustes de tienda tal como los usa el panel, con los beneficios normalizados. */
export const toStorefrontSettingsRow = (row: Tables<'storefront_settings'>): StorefrontSettingsRow => ({
  ...row,
  benefits: toStorefrontBenefits(row.benefits)
})

/** Formatea un monto con la moneda de la tienda en locale es-MX. */
export const formatStorefrontCurrency = (amount: number | null | undefined, currency = 'MXN'): string => {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2
  }).format(amount ?? 0)
}

/** Ruta base de la tienda de una empresa. */
export const storefrontPath = (slug: string, path = ''): string => {
  return `/stores/${slug}${path}`
}

/**
 * Normaliza un número de WhatsApp a solo dígitos (formato internacional),
 * removiendo espacios, guiones, paréntesis y el prefijo «+».
 * Retorna null si no queda un número utilizable.
 */
export const sanitizeWhatsappPhone = (phone: string | null | undefined): string | null => {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 8 ? digits : null
}

/**
 * Construye un enlace de WhatsApp para contactar a la tienda, con mensaje
 * opcional prellenado. Retorna null si el número no es válido.
 */
export const buildWhatsappLink = (
  phone: string | null | undefined,
  message?: string
): string | null => {
  const digits = sanitizeWhatsappPhone(phone)
  if (!digits) return null
  const base = `https://api.whatsapp.com/send?phone=${digits}`
  return message ? `${base}&text=${encodeURIComponent(message)}` : base
}
