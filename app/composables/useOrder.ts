import type { Database, Tables, TablesUpdate } from '~/types/database.types'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DeliveryShortage, PrepareDeliveryResult } from '~/types/sales.types'
import type { SalesSettingsDatabase } from '~/types/salesSettings.types'
import { isCreditLimitError } from '~/utils/receivables'

type Order = Tables<'order'>
type OrderRowView = Database['public']['Views']['v_orders']['Row']
type OrderUpdate = TablesUpdate<'order'>
type OrderType = Database['public']['Enums']['order_type']

export const useOrder = () => {
  const supabase = useSupabase()

  /**
   * Órdenes de la empresa. Por defecto solo las activas; `archived: true`
   * devuelve únicamente las archivadas (vista «Órdenes archivadas»).
   */
  const getOrdersByCompany = async (
    companyId: string,
    options: { archived?: boolean } = {}
  ): Promise<OrderRowView[]> => {
    if (!companyId) return []
    const active = options.archived !== true

    // Por bloques: una consulta simple se corta en 1000 filas (ver utils/pagination.ts).
    const { data, error } = await fetchAllRows((from, to) => supabase
      .from('v_orders')
      .select('*')
      .eq('company_id', companyId)
      .eq('active', active)
      .order(active ? 'order_date' : 'archived_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to))

    if (error) {
      console.error('Error fetching orders by company:', error)
      return []
    }

    return data
  }

  const getOrderById = async (id: string, companyId: string): Promise<Order | null> => {
    if (!companyId) return null

    const { data, error } = await supabase
      .from('order')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()

    if (error) {
      console.error('Error fetching order:', error)
      return null
    }

    return data
  }

  const getOrderViewById = async (id: string, companyId: string): Promise<OrderRowView | null> => {
    if (!companyId) return null

    const { data, error } = await supabase
      .from('v_orders')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()

    if (error) {
      console.error('Error fetching order view:', error)
      return null
    }

    return data
  }

  const getOrdersByProject = async (
    projectId: string,
    companyId: string
  ): Promise<OrderRowView[]> => {
    if (!projectId || !companyId) return []

    const { data, error } = await supabase
      .from('v_orders')
      .select('*')
      .eq('company_id', companyId)
      .eq('project_id', projectId)
      .eq('active', true)
      .order('order_date', { ascending: false })

    if (error) {
      console.error('Error fetching orders by project:', error)
      return []
    }

    return data || []
  }

  const updateOrder = async (
    id: string,
    companyId: string,
    updates: OrderUpdate
  ): Promise<Order | null> => {
    const user = await useSupabaseUser()
    if (!companyId) return null

    const { data, error } = await supabase
      .from('order')
      .update({
        ...updates,
        updated_by: user?.id
      })
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .maybeSingle()

    if (error) {
      console.error('Error updating order:', error)
      return null
    }

    return data
  }

  const createDraftOrder = async (params: {
    companyId: string
    orderType: OrderType
    partnerId: string
    currency?: string
    taxRate?: number
  }): Promise<string | null> => {
    const { data, error } = await supabase.rpc('create_order', {
      p_company_id: params.companyId,
      p_order_type: params.orderType,
      p_partner_id: params.partnerId,
      p_currency: params.currency ?? 'MXN',
      p_tax_rate: params.taxRate ?? 16
    })

    if (error) {
      console.error('Error creating order:', error)
      return null
    }

    return data
  }

  const previewOrderStockShortages = async (
    orderId: string
  ): Promise<
    { product_id: string; product_name: string; requested: number; available: number }[]
  > => {
    const { data, error } = await supabase.rpc('preview_order_stock_shortages', {
      p_order_id: orderId
    })

    if (error) {
      console.error('Error previewing order stock:', error)
      return []
    }

    if (!data?.length) return []

    return data.map((row) => ({
      product_id: row.product_id,
      product_name: row.product_name,
      requested: Number(row.requested),
      available: Number(row.available)
    }))
  }

  /**
   * Confirma una orden en borrador. Si la empresa activó el bloqueo por
   * límite de crédito (TRY-45) y la venta lo excede, la base la rechaza con
   * un mensaje en español y `creditLimitExceeded = true`. Owner/admin pueden
   * reintentar con `overrideCreditLimit` (la base valida el rol).
   */
  const postOrderById = async (
    orderId: string,
    options: { overrideCreditLimit?: boolean } = {}
  ): Promise<{ success: boolean; errorMessage: string | null; creditLimitExceeded: boolean }> => {
    // Cast temporal: el parámetro nuevo aún no está en database.types.ts.
    const client = supabase as unknown as SupabaseClient<SalesSettingsDatabase>
    const { data, error } = await client.rpc('post_order', {
      p_order_id: orderId,
      ...(options.overrideCreditLimit ? { p_override_credit_limit: true } : {})
    })

    if (error) {
      console.error('Error posting order:', error)
      return {
        success: false,
        errorMessage: error.message?.trim() || 'No se pudo confirmar la orden.',
        creditLimitExceeded: isCreditLimitError(error)
      }
    }

    return { success: Boolean(data), errorMessage: null, creditLimitExceeded: false }
  }

  const cancelOrderById = async (orderId: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('cancel_order', { p_order_id: orderId })

    if (error) {
      console.error('Error cancelling order:', error)
      return false
    }

    return Boolean(data)
  }

  /**
   * Archiva una orden cerrada: deja de verse en listados, tablero y reportes.
   * Las reglas las aplica el RPC `archive_order` (ver utils/orderArchive.ts).
   */
  const archiveOrderById = async (
    orderId: string
  ): Promise<{ success: boolean; errorMessage: string | null }> => {
    const { data, error } = await supabase.rpc(
      'archive_order' as never,
      { p_order_id: orderId } as never
    )

    if (error) {
      console.error('Error archiving order:', error)
      return {
        success: false,
        errorMessage: archiveErrorMessage(error.message, 'No se pudo archivar la orden.')
      }
    }

    return { success: Boolean(data), errorMessage: null }
  }

  /** Restaura una orden archivada: vuelve a listados y reportes. */
  const unarchiveOrderById = async (
    orderId: string
  ): Promise<{ success: boolean; errorMessage: string | null }> => {
    const { data, error } = await supabase.rpc(
      'unarchive_order' as never,
      { p_order_id: orderId } as never
    )

    if (error) {
      console.error('Error restoring order:', error)
      return {
        success: false,
        errorMessage: archiveErrorMessage(error.message, 'No se pudo restaurar la orden.')
      }
    }

    return { success: Boolean(data), errorMessage: null }
  }

  const addOrderLineRpc = async (params: {
    orderId: string
    productId?: string | null
    description?: string | null
    quantity?: number
    unitPrice?: number
    unitCost?: number
    discountPercent?: number
    taxRate?: number | null
  }): Promise<string | null> => {
    const { data, error } = await supabase.rpc('add_order_line', {
      p_order_id: params.orderId,
      p_product_id: params.productId ?? undefined,
      p_description: params.description ?? undefined,
      p_quantity: params.quantity ?? 1,
      p_unit_price: params.unitPrice ?? 0,
      p_unit_cost: params.unitCost ?? 0,
      p_discount_percent: params.discountPercent ?? 0,
      p_tax_rate: params.taxRate ?? undefined
    })

    if (error) {
      console.error('Error adding order line:', error)
      return null
    }

    return data
  }

  const getOrdersByPartner = async (
    partnerId: string,
    companyId: string
  ): Promise<OrderRowView[]> => {
    if (!partnerId || !companyId) return []

    const { data, error } = await supabase
      .from('v_orders')
      .select('*')
      .eq('company_id', companyId)
      .eq('partner_id', partnerId)
      .eq('active', true)
      .order('order_date', { ascending: false })

    if (error) {
      console.error('Error fetching orders by partner:', error)
      return []
    }

    return data ?? []
  }

  /**
   * «Preparar entrega»: crea (o actualiza) el picking en borrador con lo
   * pendiente. Es el momento en que se reserva el stock.
   */
  const prepareDelivery = async (
    orderId: string
  ): Promise<{ result: PrepareDeliveryResult | null; errorMessage: string | null }> => {
    const { data, error } = await supabase.rpc(
      'prepare_order_delivery' as never,
      { p_order_id: orderId } as never
    )

    if (error) {
      console.error('Error preparing order delivery:', error)
      return { result: null, errorMessage: error.message?.trim() || 'No se pudo preparar la entrega.' }
    }

    return { result: data as unknown as PrepareDeliveryResult, errorMessage: null }
  }

  /** Productos cuyo pendiente supera lo disponible en el almacén de la orden. */
  const getDeliveryShortages = async (orderId: string): Promise<DeliveryShortage[]> => {
    const { data, error } = await supabase.rpc(
      'get_order_delivery_shortages' as never,
      { p_order_id: orderId } as never
    )

    if (error) {
      console.error('Error fetching delivery shortages:', error)
      return []
    }

    return (data as unknown as DeliveryShortage[]) ?? []
  }

  return {
    prepareDelivery,
    getDeliveryShortages,
    getOrdersByCompany,
    getOrderById,
    getOrderViewById,
    getOrdersByProject,
    getOrdersByPartner,
    updateOrder,
    createDraftOrder,
    previewOrderStockShortages,
    postOrderById,
    cancelOrderById,
    archiveOrderById,
    unarchiveOrderById,
    addOrderLineRpc
  }
}
