import {
  toStorefrontPaymentEventRow,
  type PaymentEventResult,
  type StorefrontPaymentEventRow
} from '~/utils/storefrontPaymentEvents'

/**
 * Bitácora de pagos en línea de la tienda (`storefront_payment_event`, TRY-72).
 * Solo lectura: la escribe el servidor con service_role al procesar el webhook
 * y la verificación de Stripe. El RLS deja leerla solo a owner/admin.
 *
 * Documentado en `docs/storefront-stripe.md` («Bitácora de pagos en línea»).
 */
export const useStorefrontPaymentEvent = () => {
  const supabase = useSupabase()

  /** Últimos eventos de la empresa, opcionalmente filtrados por resultado. */
  const getRecent = async (
    companyId: string,
    options: { result?: PaymentEventResult | null; limit?: number } = {}
  ): Promise<StorefrontPaymentEventRow[]> => {
    if (!companyId) return []
    let query = supabase
      .from('storefront_payment_event')
      .select('*')
      .eq('company_id', companyId)
    if (options.result) query = query.eq('result', options.result)
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id')
      .limit(options.limit ?? 50)
    if (error) {
      console.error('Error fetching storefront payment events:', error)
      return []
    }
    return (data ?? []).map(toStorefrontPaymentEventRow)
  }

  /** Último evento que registró el webhook (para el indicador de salud). */
  const getLastWebhookEvent = async (companyId: string): Promise<StorefrontPaymentEventRow | null> => {
    if (!companyId) return null
    const { data, error } = await supabase
      .from('storefront_payment_event')
      .select('*')
      .eq('company_id', companyId)
      .eq('source', 'webhook')
      .order('created_at', { ascending: false })
      .order('id')
      .limit(1)
      .maybeSingle()
    if (error) {
      console.error('Error fetching last storefront webhook event:', error)
      return null
    }
    return data ? toStorefrontPaymentEventRow(data) : null
  }

  return { getRecent, getLastWebhookEvent }
}
