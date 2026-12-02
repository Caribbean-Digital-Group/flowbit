import type { SupabaseClient } from '@supabase/supabase-js'
import type { SalesSettingsDatabase, SalesSettingsRow } from '~/types/salesSettings.types'

/**
 * Ajustes de ventas por empresa (`sales_settings`, TRY-45). Hoy solo el
 * bloqueo opcional por límite de crédito. Sin fila = valores por defecto
 * (bloqueo apagado). La lee todo el equipo; solo owner/admin la escriben (RLS).
 *
 * El cast del cliente es temporal hasta regenerar database.types.ts.
 */
export const useSalesSettings = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<SalesSettingsDatabase>

  /** Ajustes de la empresa, o `null` si no hay fila o la consulta falla. */
  const getByCompany = async (companyId: string): Promise<SalesSettingsRow | null> => {
    if (!companyId) return null
    const { data, error } = await supabase
      .from('sales_settings')
      .select('*')
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) {
      console.error('Error fetching sales settings:', error)
      return null
    }
    return data
  }

  /** ¿La empresa bloquea ventas que exceden el límite de crédito? Falso ante cualquier error. */
  const isCreditLimitBlockEnabled = async (companyId: string): Promise<boolean> =>
    Boolean((await getByCompany(companyId))?.block_over_credit_limit)

  /**
   * Activa o apaga el bloqueo. Crea la fila si no existe. Devuelve un mensaje
   * de error en español, o `null` si se guardó.
   */
  const setCreditLimitBlock = async (companyId: string, enabled: boolean): Promise<string | null> => {
    if (!companyId) return 'Selecciona una empresa.'
    const user = await useSupabaseUser()
    const existing = await getByCompany(companyId)
    const { error } = existing
      ? await supabase
          .from('sales_settings')
          .update({ block_over_credit_limit: enabled, updated_by: user?.id ?? null })
          .eq('id', existing.id)
          .eq('company_id', companyId)
          .select('id')
          .single()
      : await supabase
          .from('sales_settings')
          .insert({
            company_id: companyId,
            block_over_credit_limit: enabled,
            created_by: user?.id ?? null,
            updated_by: user?.id ?? null
          })
          .select('id')
          .single()
    if (error) {
      console.error('Error saving sales settings:', error)
      // 42501: RLS rechazó el INSERT; PGRST116: el UPDATE no tocó filas (RLS).
      if (error.code === '42501' || error.code === 'PGRST116') return 'Solo el owner o un admin pueden cambiar este ajuste.'
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return 'La base de datos aún no tiene este ajuste. Aplica las migraciones pendientes con «npm run db:push».'
      }
      return 'No se pudo guardar el ajuste. Intenta de nuevo.'
    }
    return null
  }

  return { getByCompany, isCreditLimitBlockEnabled, setCreditLimitBlock }
}
