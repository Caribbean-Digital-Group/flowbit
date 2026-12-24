import type { Database, Json } from './database.types'

/**
 * Tipos temporales de la bitácora de auditoría (TRY-24).
 *
 * `types/database.types.ts` aún no incluye `audit_log` ni `v_audit_log`
 * (migración `20261210120000_create_audit_log`). Este shim replica el shape que
 * generará Supabase para mantener TypeScript estricto sin `any`.
 *
 * Tras correr `npm run db:push && npm run db:types` puede sustituirse por
 * `Tables<'v_audit_log'>`, quitar el cast de `useAuditLog` y eliminar este archivo.
 */

export type AuditLogViewRow = {
  id: string | null
  company_id: string | null
  table_name: string | null
  record_id: string | null
  record_label: string | null
  action: string | null
  changes: Json | null
  actor_id: string | null
  created_at: string | null
  actor_name: string | null
}

export type AuditLogDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Views'> & {
    Views: Database['public']['Views'] & {
      v_audit_log: { Row: AuditLogViewRow; Relationships: [] }
    }
  }
}
