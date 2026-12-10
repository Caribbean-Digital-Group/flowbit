import type { OrderPaymentView, RegisterPaymentResult } from '~/types/sales.types'
import { toOrderPaymentView } from '~/utils/salesRows'

/**
 * Libro de pagos de las órdenes (cobros, abonos y reembolsos).
 *
 * El estado de pago de la orden lo calcula la base de datos a partir de este
 * libro: desde el cliente solo se registran, anulan o condonan pagos por RPC.
 */
export const useOrderPayment = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  const getPaymentsByOrder = async (orderId: string, companyId: string): Promise<OrderPaymentView[]> => {
    if (!orderId || !companyId) return []

    const { data, error } = await supabase
      .from('v_order_payments')
      .select('*')
      .eq('company_id', companyId)
      .eq('order_id', orderId)
      .order('paid_at', { ascending: true })

    if (error) {
      console.error('Error fetching order payments:', error)
      return []
    }

    return (data ?? []).map(toOrderPaymentView)
  }

  const registerPayment = async (params: {
    orderId: string
    amount: number
    paymentMethodId: string
    paidAt?: string | null
    reference?: string | null
    notes?: string | null
  }): Promise<RegisterPaymentResult | null> => {
    lastError.value = null

    const { data, error } = await supabase.rpc(
      'register_order_payment',
      {
        p_order_id: params.orderId,
        p_amount: params.amount,
        p_payment_method_id: params.paymentMethodId,
        // Omitir el parámetro equivale a NULL: la función usa DEFAULT NULL.
        p_paid_at: params.paidAt || undefined,
        p_reference: params.reference || undefined,
        p_notes: params.notes || undefined
      }
    )

    if (error) {
      console.error('Error registering order payment:', error)
      lastError.value = error.message?.trim() || 'No se pudo registrar el pago.'
      return null
    }

    return data as unknown as RegisterPaymentResult
  }

  const voidPayment = async (paymentId: string, reason: string): Promise<boolean> => {
    lastError.value = null

    const { error } = await supabase.rpc(
      'void_order_payment',
      { p_payment_id: paymentId, p_reason: reason }
    )

    if (error) {
      console.error('Error voiding order payment:', error)
      lastError.value = error.message?.trim() || 'No se pudo anular el pago.'
      return false
    }

    return true
  }

  const condoneBalance = async (orderId: string, reason: string): Promise<boolean> => {
    lastError.value = null

    const { error } = await supabase.rpc(
      'condone_order_balance',
      { p_order_id: orderId, p_reason: reason }
    )

    if (error) {
      console.error('Error condoning order balance:', error)
      lastError.value = error.message?.trim() || 'No se pudo condonar el saldo.'
      return false
    }

    return true
  }

  return { lastError, getPaymentsByOrder, registerPayment, voidPayment, condoneBalance }
}
