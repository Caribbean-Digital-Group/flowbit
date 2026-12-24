import type { OrderRefundView, RefundLineInput, RegisterRefundResult } from '~/types/sales.types'
import { toOrderRefundView } from '~/utils/salesRows'

/**
 * Devoluciones de venta: documento, reintegro al almacén (al costo con que
 * salió) y reembolso opcional, para cualquier canal.
 */
export const useOrderRefund = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  const getRefundsByOrder = async (orderId: string, companyId: string): Promise<OrderRefundView[]> => {
    if (!orderId || !companyId) return []

    const { data, error } = await supabase
      .from('v_order_refunds')
      .select('*')
      .eq('company_id', companyId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('Error fetching order refunds:', error)
      return []
    }

    return (data ?? []).map(toOrderRefundView)
  }

  const registerRefund = async (params: {
    orderId: string
    lines: RefundLineInput[]
    reason: string
    refundMethodId?: string | null
    refundAmount?: number | null
    restock?: boolean
  }): Promise<RegisterRefundResult | null> => {
    lastError.value = null

    const { data, error } = await supabase.rpc(
      'register_order_refund',
      {
        p_order_id: params.orderId,
        p_lines: params.lines,
        p_reason: params.reason,
        // Omitir el parámetro equivale a NULL: la función usa DEFAULT NULL.
        p_refund_method_id: params.refundMethodId || undefined,
        p_refund_amount: params.refundAmount ?? undefined,
        p_restock: params.restock ?? true
      }
    )

    if (error) {
      console.error('Error registering order refund:', error)
      lastError.value = error.message?.trim() || 'No se pudo registrar la devolución.'
      return null
    }

    return data as unknown as RegisterRefundResult
  }

  return { lastError, getRefundsByOrder, registerRefund }
}
