/**
 * Listas de precios por cliente y por volumen (TRY-41).
 *
 * Funciones puras: no tocan Supabase. El composable `usePricelist` lee las
 * filas y estas funciones deciden qué precio sugerir en una línea de venta.
 *
 * Orden de resolución:
 *   1. La lista asignada al cliente en la empresa (`partner_pricelist`).
 *   2. Si no tiene, la lista predeterminada de la empresa (`is_default`).
 *   3. Si ninguna lista vigente tiene el producto, el precio base del producto.
 *
 * Dentro de una lista gana la partida vigente con la mayor `min_quantity`
 * que no supere la cantidad de la línea (escalones por volumen).
 * Documentación: docs/pricelists.md.
 */

/** Lo mínimo de `product_pricelist` que necesita la resolución. */
export interface PricelistHeader {
  id: string
  name: string
  is_active: boolean | null
  is_default: boolean | null
  start_date: string | null
  end_date: string | null
}

/** Lo mínimo de `product_pricelist_item` que necesita la resolución. */
export interface PricelistTier {
  product_id: string
  price: number
  min_quantity: number | null
  discount_percent: number | null
  start_date: string | null
  end_date: string | null
}

export interface ResolvedPrice {
  /** Precio unitario antes del descuento de la partida. */
  unitPrice: number
  /** Descuento de la partida (0–100). */
  discountPercent: number
  /** Cantidad mínima del escalón aplicado. */
  minQuantity: number
}

export interface PricelistSuggestion extends ResolvedPrice {
  pricelistId: string
  pricelistName: string
  /** `partner` = lista asignada al cliente; `default` = predeterminada de la empresa. */
  source: 'partner' | 'default'
}

/** `true` si `date` (YYYY-MM-DD) cae dentro de [start, end]; los extremos vacíos no limitan. */
export const isWithinValidity = (
  date: string,
  start: string | null | undefined,
  end: string | null | undefined
): boolean => {
  if (start && date < start) return false
  if (end && date > end) return false
  return true
}

/** `true` si la lista está activa y vigente en `date`. */
export const isPricelistUsable = (list: PricelistHeader | null | undefined, date: string): boolean =>
  !!list && list.is_active !== false && isWithinValidity(date, list.start_date, list.end_date)

const toNumber = (value: number | string | null | undefined, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Escalón aplicable para `productId` y `quantity` en `date`, o `null` si la
 * lista no tiene una partida vigente para ese producto y esa cantidad.
 */
export const resolveTierPrice = (
  tiers: readonly PricelistTier[],
  productId: string,
  quantity: number,
  date: string
): ResolvedPrice | null => {
  const qty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1
  let best: PricelistTier | null = null
  let bestMin = -Infinity

  for (const tier of tiers) {
    if (tier.product_id !== productId) continue
    if (!isWithinValidity(date, tier.start_date, tier.end_date)) continue
    const min = toNumber(tier.min_quantity, 1)
    if (min > qty) continue
    if (min > bestMin) {
      best = tier
      bestMin = min
    }
  }

  if (!best) return null
  return {
    unitPrice: Math.max(0, toNumber(best.price, 0)),
    discountPercent: Math.min(100, Math.max(0, toNumber(best.discount_percent, 0))),
    minQuantity: bestMin
  }
}

/**
 * Precio sugerido para una línea de venta. Prueba la lista del cliente y, si no
 * tiene el producto, la predeterminada. `null` = usar el precio base del producto.
 */
export const suggestLinePrice = (input: {
  productId: string
  quantity: number
  date: string
  partnerList?: PricelistHeader | null
  partnerTiers?: readonly PricelistTier[]
  defaultList?: PricelistHeader | null
  defaultTiers?: readonly PricelistTier[]
}): PricelistSuggestion | null => {
  const candidates: { list: PricelistHeader | null | undefined, tiers: readonly PricelistTier[], source: 'partner' | 'default' }[] = [
    { list: input.partnerList, tiers: input.partnerTiers ?? [], source: 'partner' },
    { list: input.defaultList, tiers: input.defaultTiers ?? [], source: 'default' }
  ]

  for (const candidate of candidates) {
    const list = candidate.list
    if (!list || !isPricelistUsable(list, input.date)) continue
    if (candidate.source === 'default' && !list.is_default) continue
    // La predeterminada no se consulta dos veces si el cliente ya la tiene asignada.
    if (candidate.source === 'default' && input.partnerList?.id === list.id) continue
    const resolved = resolveTierPrice(candidate.tiers, input.productId, input.quantity, input.date)
    if (resolved) {
      return { ...resolved, pricelistId: list.id, pricelistName: list.name, source: candidate.source }
    }
  }

  return null
}

/** Texto corto para explicar de dónde salió el precio sugerido. */
export const describeSuggestion = (s: PricelistSuggestion): string => {
  const origin = s.source === 'partner' ? 'lista del cliente' : 'lista predeterminada'
  const tier = s.minQuantity > 1 ? ` · desde ${s.minQuantity} pzas` : ''
  const discount = s.discountPercent > 0 ? ` · ${s.discountPercent}% desc.` : ''
  return `Precio de la ${origin} «${s.pricelistName}»${tier}${discount}`
}

/** Partida capturada en el editor de una lista (antes de guardar). */
export interface PricelistTierDraft {
  product_id: string
  min_quantity: number
  price: number
  discount_percent: number
  start_date: string
  end_date: string
}

/**
 * Valida las partidas del editor. Devuelve un mensaje por problema, en español;
 * lista vacía = se puede guardar.
 */
export const validateTierDrafts = (drafts: readonly PricelistTierDraft[]): string[] => {
  const errors: string[] = []
  const seen = new Set<string>()

  drafts.forEach((d, i) => {
    const row = i + 1
    if (!d.product_id) errors.push(`Renglón ${row}: elige un producto.`)
    if (!(Number.isFinite(d.min_quantity) && d.min_quantity > 0)) {
      errors.push(`Renglón ${row}: la cantidad mínima debe ser mayor que cero.`)
    }
    if (!(Number.isFinite(d.price) && d.price >= 0)) {
      errors.push(`Renglón ${row}: el precio no puede ser negativo.`)
    }
    if (!(Number.isFinite(d.discount_percent) && d.discount_percent >= 0 && d.discount_percent <= 100)) {
      errors.push(`Renglón ${row}: el descuento debe estar entre 0 y 100.`)
    }
    if (d.start_date && d.end_date && d.end_date < d.start_date) {
      errors.push(`Renglón ${row}: la vigencia termina antes de empezar.`)
    }
    if (d.product_id) {
      const key = `${d.product_id}|${d.min_quantity}`
      if (seen.has(key)) errors.push(`Renglón ${row}: el producto ya tiene un escalón con esa cantidad mínima.`)
      seen.add(key)
    }
  })

  return errors
}
