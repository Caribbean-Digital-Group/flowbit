import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuditLogDatabase } from '~/types/auditLog.types'
import { toAuditEntries, type AuditAction, type AuditEntry } from '~/utils/auditLog'

/**
 * Bitácora de auditoría (TRY-24): quién cambió qué y cuándo.
 *
 * Solo lectura. La escribe el trigger `audit_row_change()` de la base y la
 * leen owner/admin (RLS). Para un member las consultas regresan vacías.
 *
 * El cast del cliente es temporal hasta regenerar database.types.ts
 * (ver types/auditLog.types.ts).
 */
export const useAuditLog = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<AuditLogDatabase>
  const lastError = ref<string | null>(null)

  const describeError = (error: { code?: string; message?: string }): string => {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return 'La base de datos aún no tiene la bitácora. Aplica las migraciones pendientes con «npm run db:push».'
    }
    return error.message?.trim() || 'No se pudo leer la bitácora.'
  }

  /** Historial de un registro, del cambio más reciente al más antiguo. */
  const getRecordHistory = async (
    companyId: string,
    tableName: string,
    recordId: string,
    limit = 100
  ): Promise<AuditEntry[]> => {
    if (!companyId || !tableName || !recordId) return []
    lastError.value = null
    const { data, error } = await supabase
      .from('v_audit_log')
      .select('*')
      .eq('company_id', companyId)
      .eq('table_name', tableName)
      .eq('record_id', recordId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit)
    if (error) {
      console.error('Error fetching record history:', error)
      lastError.value = describeError(error)
      return []
    }
    return toAuditEntries(data ?? [])
  }

  /** Cambios recientes de la empresa, con filtros opcionales. */
  const getRecentChanges = async (
    companyId: string,
    filters: { tableName?: string | null; action?: AuditAction | null; from?: string | null; to?: string | null; limit?: number } = {}
  ): Promise<AuditEntry[]> => {
    if (!companyId) return []
    lastError.value = null
    let query = supabase
      .from('v_audit_log')
      .select('*')
      .eq('company_id', companyId)
    if (filters.tableName) query = query.eq('table_name', filters.tableName)
    if (filters.action) query = query.eq('action', filters.action)
    // Fechas de calendario en hora local; `to` va incluida (se compara contra el día siguiente).
    if (filters.from) query = query.gte('created_at', new Date(`${filters.from}T00:00:00`).toISOString())
    if (filters.to) {
      const end = new Date(`${filters.to}T00:00:00`)
      end.setDate(end.getDate() + 1)
      query = query.lt('created_at', end.toISOString())
    }
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(filters.limit ?? 200)
    if (error) {
      console.error('Error fetching audit log:', error)
      lastError.value = describeError(error)
      return []
    }
    return toAuditEntries(data ?? [])
  }

  return { lastError, getRecordHistory, getRecentChanges }
}
