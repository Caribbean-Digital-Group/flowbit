import type { Tables } from '~/types/database.types'
import type { NotificationSettingsColumns } from '~/utils/notifications'

export type NotificationSettingsRow = Tables<'notification_settings'>
export type NotificationOutboxRow = Tables<'notification_outbox'>

/** Lo que ofrece esta instalación (`GET /api/notifications/status`). */
export interface NotificationPlatformStatus {
  platform_available: boolean
  platform_daily_limit: number | null
  platform_from_email: string | null
  custom_smtp_available: boolean
  dispatcher_available: boolean
}

export interface SmtpPasswordStatus {
  passwordSet: boolean
  updatedAt: string | null
}

export interface TestEmailResult {
  status: 'sent' | 'failed' | 'skipped' | 'retry' | 'queued'
  message: string
}

/** Registros que generan avisos por correo y admiten «Reenviar notificación» (TRY-106). */
export type NotificationEntityType = 'order' | 'approval_request' | 'expense'

const ADMIN_ONLY = 'Solo el owner o un admin pueden cambiar las notificaciones.'
const MISSING_MIGRATION = 'La base de datos aún no tiene las notificaciones. Aplica las migraciones pendientes con «npm run db:push».'

/**
 * Avisos por correo de la empresa (TRY-35): ajustes (`notification_settings`),
 * contraseña SMTP (vía `/api/notifications/smtp-password`, nunca directo a la
 * base), correo de prueba e historial (`notification_outbox`). Solo owner/admin.
 *
 * Documentado en `docs/notifications.md`.
 */
export const useNotificationSettings = () => {
  const supabase = useSupabase()

  const authHeaders = async (): Promise<Record<string, string>> => {
    const session = await useSupabaseSession()
    return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}
  }

  const getPlatformStatus = async (): Promise<NotificationPlatformStatus | null> => {
    try {
      return await $fetch<NotificationPlatformStatus>('/api/notifications/status')
    } catch (error) {
      console.error('Error fetching notification platform status:', error)
      return null
    }
  }

  const getSettings = async (companyId: string): Promise<NotificationSettingsRow | null> => {
    if (!companyId) return null
    const { data, error } = await supabase
      .from('notification_settings')
      .select('*')
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) {
      console.error('Error fetching notification settings:', error)
      return null
    }
    return data
  }

  /** Crea o actualiza la fila de la empresa. Devuelve un error en español o `null`. */
  const saveSettings = async (companyId: string, columns: NotificationSettingsColumns): Promise<string | null> => {
    if (!companyId) return 'Selecciona una empresa.'
    const user = await useSupabaseUser()
    const existing = await getSettings(companyId)
    const { error } = existing
      ? await supabase
          .from('notification_settings')
          .update({ ...columns, updated_by: user?.id ?? null })
          .eq('id', existing.id)
          .eq('company_id', companyId)
          .select('id')
          .single()
      : await supabase
          .from('notification_settings')
          .insert({ ...columns, company_id: companyId, created_by: user?.id ?? null, updated_by: user?.id ?? null })
          .select('id')
          .single()
    if (error) {
      console.error('Error saving notification settings:', error)
      if (error.code === '42501' || error.code === 'PGRST116') return ADMIN_ONLY
      if (error.code === '42P01' || error.code === 'PGRST205') return MISSING_MIGRATION
      if (error.code === '23514') return 'Revisa los datos: falta el servidor, el puerto o el remitente del SMTP propio.'
      return 'No se pudieron guardar las notificaciones. Intenta de nuevo.'
    }
    return null
  }

  const getSmtpPasswordStatus = async (companyId: string): Promise<SmtpPasswordStatus> => {
    const { data, error } = await supabase.rpc('get_notification_smtp_status', { p_company_id: companyId })
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      if (error) console.error('Error fetching SMTP password status:', error)
      return { passwordSet: false, updatedAt: null }
    }
    return {
      passwordSet: data.password_set === true,
      updatedAt: typeof data.updated_at === 'string' ? data.updated_at : null
    }
  }

  /** Cifra y guarda la contraseña en el servidor. `null` la borra. Devuelve un error o `null`. */
  const saveSmtpPassword = async (companyId: string, password: string | null): Promise<string | null> => {
    try {
      await $fetch('/api/notifications/smtp-password', {
        method: 'POST',
        headers: await authHeaders(),
        body: { companyId, password }
      })
      return null
    } catch (error) {
      console.error('Error saving SMTP password:', error)
      const data = (error as { data?: { message?: string; status?: string } }).data
      if (data?.status === 'encryption_unavailable') {
        return 'Esta instalación no tiene configurada la llave de cifrado (NOTIFICATIONS_ENCRYPTION_KEY): no se pueden guardar contraseñas SMTP.'
      }
      if (data?.status === 'unauthorized' || data?.message?.includes('Not allowed')) return ADMIN_ONLY
      return 'No se pudo guardar la contraseña. Intenta de nuevo.'
    }
  }

  /** Últimos avisos de la empresa (historial). */
  const getOutbox = async (companyId: string, limit = 50): Promise<NotificationOutboxRow[]> => {
    if (!companyId) return []
    const { data, error } = await supabase
      .from('notification_outbox')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .order('id')
      .limit(limit)
    if (error) {
      console.error('Error fetching notification outbox:', error)
      return []
    }
    return data ?? []
  }

  /** Despacha al momento un correo ya encolado (prueba, reenvío o cotización al cliente). Si el servidor no responde, queda en cola. */
  const dispatchNow = async (id: string, sentMessage: string, failedMessage: string): Promise<TestEmailResult> => {
    try {
      const response = await $fetch<{ results?: { status: TestEmailResult['status']; error?: string }[] }>(
        '/api/notifications/dispatch',
        { method: 'POST', headers: await authHeaders(), body: { id } }
      )
      const result = response.results?.[0]
      if (!result) return { status: 'queued', message: 'El correo quedó en cola y saldrá en unos minutos.' }
      if (result.status === 'sent') return { status: 'sent', message: sentMessage }
      return { status: result.status, message: result.error ?? failedMessage }
    } catch (dispatchError) {
      console.error('Error dispatching notification:', dispatchError)
      return { status: 'queued', message: 'El correo quedó en cola: el servidor de envío no respondió ahora.' }
    }
  }

  /** Encola un correo de prueba y lo despacha al momento. */
  const sendTest = async (companyId: string): Promise<TestEmailResult> => {
    const { data: id, error } = await supabase.rpc('queue_notification_test', { p_company_id: companyId })
    if (error || !id) {
      console.error('Error queueing test notification:', error)
      return { status: 'failed', message: error?.message ?? 'No se pudo preparar el correo de prueba.' }
    }
    return dispatchNow(id, 'Correo de prueba enviado. Revisa la bandeja de entrada (y la de spam).', 'No se pudo enviar el correo de prueba.')
  }

  /**
   * «Reenviar notificación» de un registro (TRY-106): copia su último aviso en la
   * cola con los destinatarios actuales y lo despacha al momento.
   */
  const resendForRecord = async (entityType: NotificationEntityType, entityId: string): Promise<TestEmailResult> => {
    const { data: id, error } = await supabase.rpc('resend_record_notification', { p_entity_type: entityType, p_entity_id: entityId })
    if (error || !id) {
      console.error('Error resending notification:', error)
      return { status: 'failed', message: error?.message ?? 'No se pudo reenviar la notificación.' }
    }
    return dispatchNow(id, 'Notificación reenviada. Llegará a los destinatarios configurados en Notificaciones.', 'No se pudo reenviar la notificación.')
  }

  /** Devuelve a la cola un aviso fallido u omitido. Devuelve un error en español o `null`. */
  const retry = async (id: string): Promise<string | null> => {
    const { data, error } = await supabase.rpc('retry_notification', { p_id: id })
    if (error) {
      console.error('Error retrying notification:', error)
      if (error.code === '42501') return ADMIN_ONLY
      // Con HINT, el mensaje de la base ya está escrito para la persona.
      return error.hint ? error.message : 'No se pudo reintentar el envío. Intenta de nuevo.'
    }
    return data === true ? null : 'Este aviso ya no está pendiente de reintento. Actualiza el historial.'
  }

  return {
    getPlatformStatus,
    getSettings,
    saveSettings,
    getSmtpPasswordStatus,
    saveSmtpPassword,
    getOutbox,
    dispatchNow,
    sendTest,
    resendForRecord,
    retry
  }
}
