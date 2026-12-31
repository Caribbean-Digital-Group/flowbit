import type { Tables } from '~/types/database.types'

/** Producto que se puede cobrar en un servicio, con lo que hace falta para proponer precio e impuesto. */
export type ServiceProductOption = {
  value: string
  label: string
  is_rate: boolean
  sale_price: number
  tax_rate: number
}

const toOption = (
  product: Pick<Tables<'product'>, 'id' | 'name' | 'display_name' | 'is_rate' | 'sale_price' | 'tax_rate'>
): ServiceProductOption => ({
  value: product.id,
  label: product.display_name?.trim() || product.name,
  is_rate: product.is_rate,
  sale_price: Number(product.sale_price ?? 0),
  tax_rate: Number(product.tax_rate ?? 0)
})

/**
 * Productos que se cobran en un servicio (TRY-169): las tarifas (`is_rate`) para la
 * tarifa base y los productos sin inventario que se venden, para los cargos extra.
 */
export const useServiceRateOptions = () => {
  const supabase = useSupabase()

  const getServiceProducts = async (companyId: string): Promise<ServiceProductOption[]> => {
    if (!companyId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('product')
        .select('id, name, display_name, is_rate, sale_price, tax_rate')
        .eq('company_id', companyId)
        .eq('status', 'active')
        .or('is_rate.eq.true,and(can_be_sold.eq.true,is_stockable.eq.false)')
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service products:', error); return [] }
    return data.map(toOption)
  }

  return { getServiceProducts }
}
