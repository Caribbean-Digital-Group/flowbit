import type { Database } from './database.types'

/**
 * Tipos temporales de los ajustes de ventas y del bloqueo por límite de
 * crédito (TRY-45).
 *
 * `types/database.types.ts` aún no incluye la tabla `sales_settings` ni el
 * nuevo parámetro `p_override_credit_limit` de `post_order` (migración
 * `20261206120000_credit_limit_block`). Este shim replica el shape que
 * generará Supabase para mantener TypeScript estricto sin `any`.
 *
 * Las columnas `default_sale_terms` y `default_purchase_terms` (TRY-129,
 * migración `20261219120000_add_default_terms_to_sales_settings`) tampoco
 * están aún en los tipos generados.
 *
 * Tras correr `npm run db:push && npm run db:types` puede sustituirse por
 * `Tables<'sales_settings'>` y este archivo puede eliminarse.
 */

export type SalesSettingsRow = {
  id: string
  company_id: string
  block_over_credit_limit: boolean
  default_sale_terms: string | null
  default_purchase_terms: string | null
  active: boolean | null
  created_at: string | null
  updated_at: string | null
  created_by: string | null
  updated_by: string | null
}

export type SalesSettingsInsert = {
  id?: string
  company_id: string
  block_over_credit_limit?: boolean
  default_sale_terms?: string | null
  default_purchase_terms?: string | null
  active?: boolean | null
  created_at?: string | null
  updated_at?: string | null
  created_by?: string | null
  updated_by?: string | null
}

export type SalesSettingsUpdate = Partial<SalesSettingsInsert>

export type SalesSettingsDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables' | 'Functions'> & {
    Tables: Database['public']['Tables'] & {
      sales_settings: {
        Row: SalesSettingsRow
        Insert: SalesSettingsInsert
        Update: SalesSettingsUpdate
        Relationships: []
      }
    }
    Functions: Omit<Database['public']['Functions'], 'post_order'> & {
      post_order: {
        Args: { p_order_id: string; p_override_credit_limit?: boolean }
        Returns: boolean
      }
    }
  }
}
