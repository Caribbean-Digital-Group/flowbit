import type { Json } from '~/types/database.types'
import { mergeBlockerMessage, toMergePreview, type MergePreview } from '~/utils/partnerDuplicates'

interface RpcError { message: string, code?: string, details?: string | null }

/**
 * Fusión de contactos duplicados (TRY-123). Solo owner/admin; las reglas y el
 * movimiento de datos viven en la base (`preview_partner_merge`, `merge_partner`).
 */
export const usePartnerMerge = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  const callRpc = async (
    fn: 'preview_partner_merge' | 'merge_partner',
    companyId: string,
    sourceId: string,
    targetId: string
  ): Promise<Json | null> => {
    lastError.value = null
    // Los RPC se suman a los tipos generados con `npm run db:types`, tras aplicar la migración.
    const { data, error } = await supabase.rpc(fn as never, {
      p_company_id: companyId, p_source: sourceId, p_target: targetId
    } as never) as { data: Json | null, error: RpcError | null }

    if (error) {
      console.error(`Error in ${fn}:`, error)
      lastError.value = error.code === 'PGRST202'
        ? 'La base de datos aún no permite fusionar contactos. Aplica las migraciones pendientes con «npm run db:push».'
        : error.code === '42501'
          ? 'Solo un owner o admin de la empresa puede fusionar contactos.'
          : mergeBlockerMessage(error.details) ?? 'No se pudo completar la fusión. No se cambió nada.'
      return null
    }
    return data
  }

  /** Qué se movería y si algo lo impide. No cambia nada. */
  const previewMerge = async (companyId: string, sourceId: string, targetId: string): Promise<MergePreview | null> =>
    toMergePreview(await callRpc('preview_partner_merge', companyId, sourceId, targetId))

  /** Pasa todo de `sourceId` a `targetId` y retira el origen. */
  const mergePartner = async (companyId: string, sourceId: string, targetId: string): Promise<boolean> =>
    await callRpc('merge_partner', companyId, sourceId, targetId) !== null

  return { lastError, previewMerge, mergePartner }
}
