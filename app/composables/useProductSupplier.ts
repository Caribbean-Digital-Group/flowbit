import type { Tables, TablesInsert, TablesUpdate } from '~/types/database.types'
import { fetchAllRows, fetchByIdChunks } from '~/utils/pagination'
import type { SupplierOption } from '~/utils/restock'

export type ProductSupplier = Tables<'product_supplier'>

export type ProductSupplierWithPartner = ProductSupplier & {
  partner: Pick<Tables<'partner'>, 'id' | 'name' | 'display_name'> | null
}

export type ProductSupplierInput = Pick<
  TablesInsert<'product_supplier'>,
  'partner_id' | 'unit_cost' | 'supplier_sku' | 'lead_time_days' | 'min_quantity' | 'is_preferred' | 'notes'
>

const SELECT_WITH_PARTNER = '*, partner:partner!product_supplier_partner_id_fkey(id, name, display_name)'

export const partnerLabel = (partner: ProductSupplierWithPartner['partner']): string =>
  partner?.display_name?.trim() || partner?.name?.trim() || 'Proveedor'

/** Fila de `product_supplier` → opción de compra para «Por reabastecer». */
export const toSupplierOption = (row: ProductSupplierWithPartner): SupplierOption => ({
  supplierId: row.partner_id,
  supplierName: partnerLabel(row.partner),
  unitCost: row.unit_cost,
  leadTimeDays: row.lead_time_days,
  minQuantity: row.min_quantity,
  preferred: row.is_preferred
})

/**
 * Proveedores de un producto (TRY-118): costo, SKU, tiempo de entrega,
 * cantidad mínima y preferido. Un solo preferido por producto (lo garantiza
 * un trigger, que además lo copia a `product.default_supplier_id`).
 * Documentado en `docs/inventory.md` («Proveedores por producto»).
 */
export const useProductSupplier = () => {
  const supabase = useSupabase()

  const getByProduct = async (
    companyId: string,
    productId: string
  ): Promise<ProductSupplierWithPartner[]> => {
    if (!companyId || !productId) return []
    const { data, error } = await supabase
      .from('product_supplier')
      .select(SELECT_WITH_PARTNER)
      .eq('company_id', companyId)
      .eq('product_id', productId)
      .eq('active', true)
      .order('is_preferred', { ascending: false })
      .order('unit_cost', { ascending: true, nullsFirst: false })
      .returns<ProductSupplierWithPartner[]>()
    if (error) { console.error('Error fetching product suppliers:', error); return [] }
    return data ?? []
  }

  /** Opciones de compra activas, agrupadas por producto. */
  const getOptionsByProducts = async (
    companyId: string,
    productIds: string[]
  ): Promise<Map<string, SupplierOption[]>> => {
    const byProduct = new Map<string, SupplierOption[]>()
    if (!companyId || productIds.length === 0) return byProduct

    const { data, error } = await fetchByIdChunks(productIds, async (chunk) =>
      fetchAllRows((from, to) =>
        supabase
          .from('product_supplier')
          .select(SELECT_WITH_PARTNER)
          .eq('company_id', companyId)
          .eq('active', true)
          .in('product_id', chunk)
          .order('id')
          .range(from, to)
          .returns<ProductSupplierWithPartner[]>()
      )
    )
    if (error) { console.error('Error fetching supplier options:', error); return byProduct }

    for (const row of data) {
      const list = byProduct.get(row.product_id) ?? []
      list.push(toSupplierOption(row))
      byProduct.set(row.product_id, list)
    }
    return byProduct
  }

  const create = async (
    companyId: string,
    productId: string,
    input: ProductSupplierInput
  ): Promise<ProductSupplier | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('product_supplier')
      .insert({
        ...input,
        company_id: companyId,
        product_id: productId,
        created_by: user?.id,
        updated_by: user?.id
      })
      .select()
      .single()
    if (error) { console.error('Error creating product supplier:', error); return null }
    return data
  }

  const update = async (
    companyId: string,
    id: string,
    updates: TablesUpdate<'product_supplier'>
  ): Promise<ProductSupplier | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('product_supplier')
      .update({ ...updates, updated_by: user?.id })
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()
    if (error) { console.error('Error updating product supplier:', error); return null }
    return data
  }

  const setPreferred = async (companyId: string, id: string): Promise<boolean> =>
    (await update(companyId, id, { is_preferred: true })) !== null

  const archive = async (companyId: string, id: string): Promise<boolean> =>
    (await update(companyId, id, { active: false })) !== null

  return { getByProduct, getOptionsByProducts, create, update, setPreferred, archive }
}
