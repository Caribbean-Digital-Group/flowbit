import type { LearningRankingRow } from '~/utils/valle/learning'
import { normalizeGuideCompletion } from '~/utils/valle/learning'

export interface CompleteGuideResult {
  /** `true` si la lección quedó registrada (o ya lo estaba). */
  ok: boolean
  already: boolean
  /** XP realmente otorgado: 0 si ya se alcanzó el tope del día. */
  xp: number
  errorMessage: string | null
}

/**
 * Aprendizaje de Valle Bit: lecciones del manual completadas por la persona.
 * La tabla es de solo lectura (cada quien ve lo suyo); completar una lección y
 * el ranking van por RPC.
 */
export const useValleLearning = () => {
  const supabase = useSupabase()

  /** `true` si la migración de aprendizaje aún no está aplicada. */
  const isUnavailable = ref(false)

  // 42P01 / PGRST205 tabla inexistente · 42883 / PGRST202 función inexistente
  const isMissingSchema = (code: string | undefined): boolean =>
    code === '42P01' || code === 'PGRST205' || code === '42883' || code === 'PGRST202'

  /** Ids de las guías que la persona ya aprendió en esta empresa. */
  const getCompleted = async (companyId: string, partnerId: string): Promise<string[]> => {
    if (!companyId || !partnerId) return []
    const { data, error } = await supabase
      .from('valle_guide_completion')
      .select('article_id')
      .eq('company_id', companyId)
      .eq('partner_id', partnerId)
      .limit(1000)

    if (error) {
      isUnavailable.value = isMissingSchema(error.code)
      if (!isUnavailable.value) console.error('Error fetching Valle Bit lessons:', error)
      return []
    }
    isUnavailable.value = false
    return (data ?? []).map(row => row.article_id)
  }

  const complete = async (companyId: string, articleId: string): Promise<CompleteGuideResult> => {
    const { data, error } = await supabase.rpc('valle_complete_guide', { p_company_id: companyId, p_article_id: articleId })

    if (error) {
      if (isMissingSchema(error.code)) {
        isUnavailable.value = true
        return { ok: false, already: false, xp: 0, errorMessage: 'Las lecciones aún no están disponibles en esta empresa.' }
      }
      console.error('Error completing Valle Bit lesson:', error)
      return { ok: false, already: false, xp: 0, errorMessage: error.message || 'No se pudo registrar la lección.' }
    }
    const result = normalizeGuideCompletion(data)
    return { ok: result.completed, already: result.already, xp: result.xp, errorMessage: null }
  }

  /** Lecciones por persona. Con los rankings ocultos solo llega la fila propia. */
  const getRanking = async (companyId: string): Promise<LearningRankingRow[]> => {
    if (!companyId) return []
    const { data, error } = await supabase.rpc('valle_get_learning_ranking', { p_company_id: companyId })
    if (error) {
      if (!isMissingSchema(error.code)) console.error('Error fetching Valle Bit learning ranking:', error)
      return []
    }
    return (data ?? []).map(row => ({
      partner_id: row.partner_id,
      guides: Number(row.guides) || 0,
      article_ids: Array.isArray(row.article_ids) ? row.article_ids.map(String) : []
    }))
  }

  return { isUnavailable, getCompleted, complete, getRanking }
}
