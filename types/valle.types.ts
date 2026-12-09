// Tipos temporales de Valle Bit (TRY-77) hasta correr `npm run db:types`
// con la migración 20261128120000_valle_avatar.sql aplicada.
import type { Database } from './database.types'

// `type` y no `interface`: supabase-js exige filas asignables a `Record<string, unknown>`.
export type ValleAvatarRow = {
  user_id: string
  /** Configuración del avatar; se valida con `normalizeAvatar` al leerla. */
  config: Record<string, unknown>
  created_at: string
  updated_at: string
}

export type ValleAvatarInsert = Pick<ValleAvatarRow, 'user_id' | 'config'>

/** Cliente de Supabase con la tabla nueva. */
export type ValleDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables'> & {
    Tables: Database['public']['Tables'] & {
      valle_avatar: {
        Row: ValleAvatarRow
        Insert: ValleAvatarInsert
        Update: Partial<ValleAvatarInsert>
        Relationships: []
      }
    }
  }
}

export type ValleMissionDifficulty = 'easy' | 'normal' | 'hard'
export type ValleMissionStatus = 'open' | 'done' | 'cancelled'

/** Misión de Valle Bit (TRY-81). Solo lectura: se escribe con los RPC `valle_*_mission`. */
export type ValleMissionRow = {
  id: string
  company_id: string
  title: string
  description: string | null
  assignee_partner_id: string | null
  due_date: string | null
  difficulty: ValleMissionDifficulty
  status: ValleMissionStatus
  completed_at: string | null
  completed_by: string | null
  active: boolean
  created_at: string
  updated_at: string
  created_by: string | null
  updated_by: string | null
}

/** Cliente de Supabase con las tablas de Valle Bit. */
export type ValleMissionDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables'> & {
    Tables: Database['public']['Tables'] & {
      valle_mission: {
        Row: ValleMissionRow
        Insert: never
        Update: never
        Relationships: []
      }
    }
  }
}

/** Lección del manual completada en Valle Bit (TRY-84). Solo lectura: se escribe con `valle_complete_guide`. */
export type ValleGuideCompletionRow = {
  id: string
  company_id: string
  partner_id: string
  article_id: string
  xp_awarded: number
  created_at: string
}
