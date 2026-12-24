/**
 * Términos y condiciones predeterminados de órdenes (TRY-129).
 *
 * La empresa guarda un texto para ventas y otro para compras en
 * `sales_settings`. El formulario «Nueva orden» lo precarga según el tipo de
 * orden y lo cambia si el usuario cambia de venta a compra, siempre que no haya
 * escrito nada propio. Lógica pura para probarla sin montar la página.
 */

export type OrderTermsType = 'sale' | 'purchase'

/** Máximo de caracteres por texto; espejo del CHECK de la migración. */
export const MAX_DEFAULT_TERMS_LENGTH = 20000

export interface DefaultOrderTerms {
  sale: string
  purchase: string
}

interface DefaultTermsSource {
  default_sale_terms?: string | null
  default_purchase_terms?: string | null
}

/** Textos predeterminados de la empresa; sin fila o sin texto → cadenas vacías. */
export const readDefaultTerms = (settings: DefaultTermsSource | null | undefined): DefaultOrderTerms => ({
  sale: settings?.default_sale_terms?.trim() ?? '',
  purchase: settings?.default_purchase_terms?.trim() ?? ''
})

/** Texto predeterminado del tipo de orden. */
export const defaultTermsFor = (defaults: DefaultOrderTerms, orderType: OrderTermsType): string =>
  orderType === 'purchase' ? defaults.purchase : defaults.sale

/**
 * Términos que debe mostrar el formulario tras cargar los ajustes o cambiar el
 * tipo de orden.
 *
 * - `current`: lo que hay hoy en el campo.
 * - `lastPrefilled`: el último texto que puso la precarga (o '' si nunca).
 * - `next`: el predeterminado del tipo de orden actual.
 *
 * Solo reemplaza si el campo está vacío o sigue igual a lo que se precargó: lo
 * que escribió o editó el usuario nunca se pisa.
 */
export const prefillTerms = (current: string, lastPrefilled: string, next: string): string => {
  const untouched = current.trim() === '' || current === lastPrefilled
  return untouched ? next : current
}

/** Valida un texto antes de guardarlo. Devuelve un mensaje en español o `null`. */
export const validateDefaultTerms = (text: string): string | null =>
  text.length > MAX_DEFAULT_TERMS_LENGTH
    ? `El texto no puede pasar de ${MAX_DEFAULT_TERMS_LENGTH.toLocaleString('es-MX')} caracteres.`
    : null
