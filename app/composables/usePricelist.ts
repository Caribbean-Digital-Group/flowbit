import type { Tables, TablesInsert, TablesUpdate } from '~/types/database.types'
import type { PricelistTierDraft } from '~/utils/pricelist'

export type PricelistRow = Tables<'product_pricelist'>
export type PricelistItemRow = Tables<'product_pricelist_item'>
export type PartnerPricelistRow = Tables<'partner_pricelist'>

/** Partida con el nombre del producto, para el editor de la lista. */
export type PricelistItemWithProduct = PricelistItemRow & {
  product: Pick<Tables<'product'>, 'id' | 'name' | 'sku' | 'sale_price'> | null
}

/**
 * Listas de precios por cliente y por volumen (TRY-41).
 *
 * - `product_pricelist` (encabezado) y `product_pricelist_item` (escalones).
 * - `partner_pricelist`: qué lista usa cada contacto en la empresa.
 * La resolución del precio es pura y está en `app/utils/pricelist.ts`.
 * Escritura solo para owner/admin (lo impone el RLS).
 */
export const usePricelist = () => {
  const supabase = useSupabase()

  // ---------------------------------------------------------------------------
  // Listas
  // ---------------------------------------------------------------------------

  const getByCompany = async (
    companyId: string,
    options: { includeArchived?: boolean } = {}
  ): Promise<PricelistRow[]> => {
    if (!companyId) return []
    const { data, error } = await fetchAllRows((from, to) => {
      let query = supabase
        .from('product_pricelist')
        .select('*')
        .eq('company_id', companyId)
      if (!options.includeArchived) query = query.eq('is_active', true)
      return query
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    })
    if (error) { console.error('Error fetching pricelists:', error); return [] }
    return data
  }

  const getById = async (id: string, companyId: string): Promise<PricelistRow | null> => {
    if (!id || !companyId) return null
    const { data, error } = await supabase
      .from('product_pricelist')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) { console.error('Error fetching pricelist:', error); return null }
    return data
  }

  const create = async (
    companyId: string,
    payload: Omit<TablesInsert<'product_pricelist'>, 'company_id'>
  ): Promise<PricelistRow | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('product_pricelist')
      .insert({ ...payload, company_id: companyId, created_by: user?.id ?? null, updated_by: user?.id ?? null })
      .select()
      .single()
    if (error) { console.error('Error creating pricelist:', error); return null }
    return data
  }

  const update = async (
    id: string,
    companyId: string,
    updates: TablesUpdate<'product_pricelist'>
  ): Promise<PricelistRow | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('product_pricelist')
      .update({ ...updates, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()
    if (error) { console.error('Error updating pricelist:', error); return null }
    return data
  }

  /** Soft-delete: la lista deja de aplicarse y sale de los selectores. */
  const archive = async (id: string, companyId: string): Promise<boolean> => {
    const user = await useSupabaseUser()
    const { error } = await supabase
      .from('product_pricelist')
      .update({ is_active: false, is_default: false, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
    if (error) { console.error('Error archiving pricelist:', error); return false }
    return true
  }

  const restore = async (id: string, companyId: string): Promise<boolean> => {
    const user = await useSupabaseUser()
    const { error } = await supabase
      .from('product_pricelist')
      .update({ is_active: true, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
    if (error) { console.error('Error restoring pricelist:', error); return false }
    return true
  }

  // ---------------------------------------------------------------------------
  // Partidas (escalones por producto)
  // ---------------------------------------------------------------------------

  const getItems = async (pricelistId: string): Promise<PricelistItemWithProduct[]> => {
    if (!pricelistId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('product_pricelist_item')
        .select('*, product:product_id(id, name, sku, sale_price)')
        .eq('pricelist_id', pricelistId)
        .order('product_id', { ascending: true })
        .order('min_quantity', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching pricelist items:', error); return [] }
    return data
  }

  /**
   * Reemplaza las partidas de la lista por `drafts`: actualiza las que siguen
   * (misma llave producto + cantidad mínima), inserta las nuevas y borra las que
   * se quitaron. Las partidas son detalle sin estado propio, como una línea de orden.
   */
  const saveItems = async (pricelistId: string, drafts: readonly PricelistTierDraft[]): Promise<boolean> => {
    if (!pricelistId) return false
    const user = await useSupabaseUser()

    const { data: current, error: readError } = await supabase
      .from('product_pricelist_item')
      .select('id, product_id, min_quantity')
      .eq('pricelist_id', pricelistId)
    if (readError) { console.error('Error reading pricelist items:', readError); return false }

    const key = (productId: string, minQty: number | null) => `${productId}|${Number(minQty ?? 1)}`
    const keep = new Set(drafts.map(d => key(d.product_id, d.min_quantity)))
    const toDelete = (current ?? []).filter(row => !keep.has(key(row.product_id, row.min_quantity))).map(row => row.id)

    if (toDelete.length) {
      for (let i = 0; i < toDelete.length; i += 150) {
        const { error } = await supabase
          .from('product_pricelist_item')
          .delete()
          .in('id', toDelete.slice(i, i + 150))
        if (error) { console.error('Error removing pricelist items:', error); return false }
      }
    }

    if (!drafts.length) return true

    const existing = new Set((current ?? []).map(row => key(row.product_id, row.min_quantity)))
    const toRow = (d: PricelistTierDraft): TablesInsert<'product_pricelist_item'> => ({
      pricelist_id: pricelistId,
      product_id: d.product_id,
      min_quantity: d.min_quantity,
      price: d.price,
      discount_percent: d.discount_percent,
      start_date: d.start_date || null,
      end_date: d.end_date || null,
      updated_by: user?.id ?? null
    })
    // Las existentes se actualizan sin tocar created_by; las nuevas lo llevan.
    const updates = drafts.filter(d => existing.has(key(d.product_id, d.min_quantity))).map(toRow)
    const inserts = drafts
      .filter(d => !existing.has(key(d.product_id, d.min_quantity)))
      .map(d => ({ ...toRow(d), created_by: user?.id ?? null }))

    for (const batch of [updates, inserts]) {
      for (let i = 0; i < batch.length; i += 500) {
        const { error } = await supabase
          .from('product_pricelist_item')
          .upsert(batch.slice(i, i + 500), { onConflict: 'pricelist_id,product_id,min_quantity' })
        if (error) { console.error('Error saving pricelist items:', error); return false }
      }
    }
    return true
  }

  // ---------------------------------------------------------------------------
  // Asignación por contacto
  // ---------------------------------------------------------------------------

  const getPartnerAssignment = async (
    companyId: string,
    partnerId: string
  ): Promise<PartnerPricelistRow | null> => {
    if (!companyId || !partnerId) return null
    const { data, error } = await supabase
      .from('partner_pricelist')
      .select('*')
      .eq('company_id', companyId)
      .eq('partner_id', partnerId)
      .eq('active', true)
      .maybeSingle()
    if (error) { console.error('Error fetching partner pricelist:', error); return null }
    return data
  }

  /** Asigna `pricelistId` al contacto; `null` lo regresa a la lista predeterminada. */
  const setPartnerPricelist = async (
    companyId: string,
    partnerId: string,
    pricelistId: string | null
  ): Promise<boolean> => {
    if (!companyId || !partnerId) return false
    const user = await useSupabaseUser()

    if (!pricelistId) {
      const { error } = await supabase
        .from('partner_pricelist')
        .update({ active: false, updated_by: user?.id ?? null })
        .eq('company_id', companyId)
        .eq('partner_id', partnerId)
      if (error) { console.error('Error clearing partner pricelist:', error); return false }
      return true
    }

    const { error } = await supabase
      .from('partner_pricelist')
      .upsert({
        company_id: companyId,
        partner_id: partnerId,
        pricelist_id: pricelistId,
        active: true,
        created_by: user?.id ?? null,
        updated_by: user?.id ?? null
      }, { onConflict: 'company_id,partner_id' })
    if (error) { console.error('Error assigning partner pricelist:', error); return false }
    return true
  }

  /** Cuántos contactos usan cada lista (para el listado). */
  const countAssignments = async (companyId: string): Promise<Record<string, number>> => {
    if (!companyId) return {}
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('partner_pricelist')
        .select('id, pricelist_id')
        .eq('company_id', companyId)
        .eq('active', true)
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error counting partner pricelists:', error); return {} }
    const counts: Record<string, number> = {}
    for (const row of data) counts[row.pricelist_id] = (counts[row.pricelist_id] ?? 0) + 1
    return counts
  }

  // ---------------------------------------------------------------------------
  // Resolución en una orden de venta
  // ---------------------------------------------------------------------------

  /**
   * Encabezados y escalones que pueden aplicar a `productId` para el cliente:
   * su lista asignada y la predeterminada de la empresa. La elección final la
   * hace `suggestLinePrice` (pura) con la cantidad y la fecha de la orden.
   */
  const getPricingContext = async (
    companyId: string,
    partnerId: string | null,
    productId: string
  ): Promise<{
    partnerList: PricelistRow | null
    partnerTiers: PricelistItemRow[]
    defaultList: PricelistRow | null
    defaultTiers: PricelistItemRow[]
  }> => {
    const empty = { partnerList: null, partnerTiers: [], defaultList: null, defaultTiers: [] }
    if (!companyId || !productId) return empty

    const [assignment, defaultRes] = await Promise.all([
      partnerId ? getPartnerAssignment(companyId, partnerId) : Promise.resolve(null),
      supabase
        .from('product_pricelist')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_default', true)
        .eq('is_active', true)
        .maybeSingle()
    ])
    if (defaultRes.error) console.error('Error fetching default pricelist:', defaultRes.error)

    const partnerList = assignment ? await getById(assignment.pricelist_id, companyId) : null
    const defaultList = defaultRes.data ?? null

    const listIds = [partnerList?.id, defaultList?.id].filter((v): v is string => !!v)
    if (!listIds.length) return { ...empty, partnerList, defaultList }

    const { data, error } = await supabase
      .from('product_pricelist_item')
      .select('*')
      .in('pricelist_id', listIds)
      .eq('product_id', productId)
    if (error) { console.error('Error fetching pricelist tiers:', error); return { ...empty, partnerList, defaultList } }

    const tiers = data ?? []
    return {
      partnerList,
      partnerTiers: partnerList ? tiers.filter(t => t.pricelist_id === partnerList.id) : [],
      defaultList,
      defaultTiers: defaultList ? tiers.filter(t => t.pricelist_id === defaultList.id) : []
    }
  }

  return {
    getByCompany,
    getById,
    create,
    update,
    archive,
    restore,
    getItems,
    saveItems,
    getPartnerAssignment,
    setPartnerPricelist,
    countAssignments,
    getPricingContext
  }
}
