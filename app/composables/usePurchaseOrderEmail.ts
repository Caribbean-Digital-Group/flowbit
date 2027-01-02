import type { Tables } from '~/types/database.types'

/** Datos para el formulario «Enviar al proveedor». */
export interface PurchaseOrderEmailDefaults {
  /** La empresa tiene activo el envío por correo. */
  enabled: boolean
  recipient: string | null
}

/**
 * Orden de compra por correo al proveedor (TRY-145). La base valida y encola
 * (`purchase_order_send_email`) y registra el envío cuando el correo sale
 * (`order_supplier_email`, solo lectura). Ver docs/notifications.md.
 */
export const usePurchaseOrderEmail = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  /** Envíos que sí salieron, del más reciente al más antiguo. */
  const getSentEmails = async (orderId: string, companyId: string): Promise<Tables<'order_supplier_email'>[]> => {
    const { data, error } = await supabase
      .from('order_supplier_email')
      .select('*')
      .eq('order_id', orderId)
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) { console.error('Error fetching supplier emails:', error); return [] }
    return data ?? []
  }

  /** `null` si no se pudo consultar. */
  const getDefaults = async (orderId: string): Promise<PurchaseOrderEmailDefaults | null> => {
    const { data, error } = await supabase.rpc('purchase_order_email_defaults', { p_order_id: orderId })
    if (error) { console.error('Error fetching purchase order email defaults:', error); return null }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    return {
      enabled: data.enabled === true,
      recipient: typeof data.recipient === 'string' ? data.recipient : null
    }
  }

  /** Encola el correo. Devuelve el id para despacharlo, o `null` con el motivo en `lastError`. */
  const queueEmail = async (orderId: string, recipient: string, message: string): Promise<string | null> => {
    lastError.value = null
    const { data, error } = await supabase.rpc('purchase_order_send_email', {
      p_order_id: orderId,
      p_recipient: recipient.trim(),
      p_message: message.trim() || undefined
    })
    if (error) {
      console.error('Error queueing purchase order email:', error)
      // Con HINT, el mensaje de la base ya está escrito para la persona.
      lastError.value = error.hint ? error.message : 'No se pudo enviar la orden. Intenta de nuevo.'
      return null
    }
    return data
  }

  return { lastError, getSentEmails, getDefaults, queueEmail }
}
