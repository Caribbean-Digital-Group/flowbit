import type { SupabaseClient } from '@supabase/supabase-js'
import type { ValleDatabase } from '~/types/valle.types'
import type { AvatarConfig } from '~/utils/valle/avatar'
import { normalizeAvatar } from '~/utils/valle/avatar'
import type { RankingRow, ValleProgress } from '~/utils/valle/progress'
import { emptyProgress, normalizeProgress } from '~/utils/valle/progress'
import { fetchByIdChunks } from '~/utils/pagination'

/**
 * Progresión de Valle Bit. El XP lo escribe la base con triggers; aquí solo se
 * lee por RPC (progreso propio y ranking) y se cambia el ajuste del ranking.
 */
export const useValleProgress = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<ValleDatabase>

  /** `true` si la migración de progresión aún no está aplicada. */
  const isUnavailable = ref(false)

  // 42883 / PGRST202 función inexistente · 42P01 / PGRST205 tabla inexistente
  const isMissingSchema = (code: string | undefined): boolean =>
    code === '42883' || code === 'PGRST202' || code === '42P01' || code === 'PGRST205'

  const getProgress = async (companyId: string): Promise<ValleProgress> => {
    if (!companyId) return emptyProgress()
    const { data, error } = await supabase.rpc('valle_get_progress' as never, { p_company_id: companyId } as never) as {
      data: unknown
      error: { message: string; code?: string } | null
    }
    if (error) {
      isUnavailable.value = isMissingSchema(error.code)
      if (!isUnavailable.value) console.error('Error fetching Valle Bit progress:', error)
      return emptyProgress()
    }
    isUnavailable.value = false
    return normalizeProgress(data)
  }

  /** XP por persona desde `since` (ISO); `null` = histórico. Oculto el ranking, solo llega la fila propia. */
  const getRanking = async (companyId: string, since: string | null): Promise<RankingRow[]> => {
    if (!companyId) return []
    const { data, error } = await supabase.rpc(
      'valle_get_ranking' as never,
      { p_company_id: companyId, p_since: since } as never
    ) as { data: RankingRow[] | null; error: { message: string; code?: string } | null }
    if (error) {
      if (!isMissingSchema(error.code)) console.error('Error fetching Valle Bit ranking:', error)
      return []
    }
    return (data ?? []).map(row => ({
      partner_id: row.partner_id,
      xp: Number(row.xp) || 0,
      events: Number(row.events) || 0,
      total_xp: Number(row.total_xp) || 0
    }))
  }

  /** Solo el owner. Devuelve el mensaje de error de la base, o `null` si se guardó. */
  const setRankingEnabled = async (companyId: string, enabled: boolean): Promise<string | null> => {
    const { error } = await supabase.rpc(
      'valle_set_ranking_enabled' as never,
      { p_company_id: companyId, p_enabled: enabled } as never
    ) as { error: { message: string; code?: string } | null }
    if (!error) return null
    if (isMissingSchema(error.code)) return 'El ranking de Valle Bit aún no está disponible en esta empresa.'
    console.error('Error updating Valle Bit ranking setting:', error)
    return error.message || 'No se pudo guardar el ajuste.'
  }

  /** Avatares de compañeros de equipo, por `user_id`. RLS solo deja ver los de quienes comparten empresa. */
  const getTeamAvatars = async (userIds: string[]): Promise<Record<string, AvatarConfig>> => {
    if (!userIds.length) return {}
    const { data, error } = await fetchByIdChunks(userIds, chunk => supabase
      .from('valle_avatar')
      .select('user_id, config')
      .in('user_id', chunk))
    if (error) console.error('Error fetching Valle Bit team avatars:', error)
    return Object.fromEntries(data.map(row => [row.user_id, normalizeAvatar(row.config)]))
  }

  return { isUnavailable, getProgress, getRanking, setRankingEnabled, getTeamAvatars }
}
