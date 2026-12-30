import type { Database } from './database.types'

/**
 * Tipos temporales de metas de venta (TRY-126), hasta que `types/database.types.ts` incluya la
 * migración `20261230130000_create_sales_target`. Después de `npm run db:types` se sustituyen por los
 * generados y este archivo se elimina.
 */
export type SalesTargetRow = {
  id: string
  company_id: string
  /** `null` = meta de toda la empresa. */
  partner_id: string | null
  year: number
  month: number
  amount: number
  active: boolean | null
  created_at: string | null
  updated_at: string | null
  created_by: string | null
  updated_by: string | null
}

/** Renglón del RPC `get_sales_target_progress`. */
export type SalesTargetProgressRow = {
  partner_id: string | null
  partner_name: string | null
  target: number
  sold: number
}

/** Cliente de Supabase extendido con la tabla y el RPC de metas. */
export type SalesTargetDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables' | 'Functions'> & {
    Tables: Database['public']['Tables'] & {
      sales_target: {
        Row: SalesTargetRow
        Insert: Partial<SalesTargetRow> & Pick<SalesTargetRow, 'company_id' | 'year' | 'month'>
        Update: Partial<SalesTargetRow>
        Relationships: []
      }
    }
    Functions: Database['public']['Functions'] & {
      get_sales_target_progress: {
        Args: { p_company_id: string; p_year: number; p_month: number }
        Returns: SalesTargetProgressRow[]
      }
    }
  }
}
