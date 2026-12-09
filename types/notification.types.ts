import type { Database, Json } from './database.types'

/**
 * Tipos temporales de los avisos por correo (TRY-35).
 *
 * `types/database.types.ts` aún no incluye las tablas ni los RPC de la
 * migración `20261209120000_create_email_notifications`. Este shim replica el
 * shape que generará Supabase para mantener TypeScript estricto sin `any`.
 * Los campos de texto con valores cerrados (modo, cifrado, estado) se dejan
 * como `string`, igual que los generará Supabase: se estrechan con los
 * helpers de `app/utils/notifications.ts`.
 *
 * Tras correr `npm run db:push && npm run db:types` puede sustituirse por
 * `Tables<'notification_settings'>` y `Tables<'notification_outbox'>`, y este
 * archivo puede eliminarse. `notification_smtp_secret` no se expone al cliente.
 */

export type NotificationSettingsRow = {
  id: string
  company_id: string
  enabled: boolean
  recipient_emails: string[]
  enabled_events: string[]
  delivery_mode: string
  smtp_host: string | null
  smtp_port: number | null
  smtp_security: string
  smtp_username: string | null
  smtp_from_email: string | null
  smtp_from_name: string | null
  reply_to: string | null
  active: boolean | null
  created_at: string | null
  updated_at: string | null
  created_by: string | null
  updated_by: string | null
}

export type NotificationSettingsInsert = {
  id?: string
  company_id: string
  enabled?: boolean
  recipient_emails?: string[]
  enabled_events?: string[]
  delivery_mode?: string
  smtp_host?: string | null
  smtp_port?: number | null
  smtp_security?: string
  smtp_username?: string | null
  smtp_from_email?: string | null
  smtp_from_name?: string | null
  reply_to?: string | null
  active?: boolean | null
  created_at?: string | null
  updated_at?: string | null
  created_by?: string | null
  updated_by?: string | null
}

export type NotificationSettingsUpdate = Partial<NotificationSettingsInsert>

export type NotificationOutboxRow = {
  id: string
  company_id: string
  event_type: string
  entity_type: string | null
  entity_id: string | null
  payload: Json
  recipients: string[]
  status: string
  attempts: number
  last_error: string | null
  delivery_mode: string | null
  next_attempt_at: string
  locked_at: string | null
  sent_at: string | null
  dedupe_key: string | null
  active: boolean | null
  created_at: string | null
  updated_at: string | null
  created_by: string | null
  updated_by: string | null
}

/** Solo lectura desde el cliente: la escriben triggers y RPC. */
type ReadOnly = Record<string, never>

export type NotificationDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables' | 'Functions'> & {
    Tables: Database['public']['Tables'] & {
      notification_settings: {
        Row: NotificationSettingsRow
        Insert: NotificationSettingsInsert
        Update: NotificationSettingsUpdate
        Relationships: []
      }
      notification_outbox: {
        Row: NotificationOutboxRow
        Insert: ReadOnly
        Update: ReadOnly
        Relationships: []
      }
    }
    Functions: Database['public']['Functions'] & {
      get_notification_smtp_status: {
        Args: { p_company_id: string }
        Returns: Json
      }
      queue_notification_test: {
        Args: { p_company_id: string }
        Returns: string
      }
      retry_notification: {
        Args: { p_id: string }
        Returns: boolean
      }
    }
  }
}
