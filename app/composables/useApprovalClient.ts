
import type { Database } from '~/types/database.types'

type DbError = { message: string; code?: string }
type Functions = Database['public']['Functions']

/** RPC del motor de aprobaciones (los que empiezan con `approval_`). */
export type ApprovalRpcName = Extract<keyof Functions, `approval_${string}`>
export type ApprovalRpcArgs<F extends ApprovalRpcName> = Functions[F]['Args']
export type ApprovalRpcReturns<F extends ApprovalRpcName> = Functions[F]['Returns']

/** RPC del motor que devuelven la solicitud actualizada (`approval_decide`, `approval_submit_request`…). */
export type ApprovalActionRpc = {
  [F in ApprovalRpcName]: Functions[F] extends { SetofOptions: { to: 'approval_request'; isSetofReturn: false } } ? F : never
}[ApprovalRpcName]

/**
 * Base común de los composables de Aprobaciones: cliente con los tipos
 * generados, último error traducido y llamada tipada a RPCs del motor.
 */
export const useApprovalClient = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  const fail = (context: string, error: DbError): null => {
    console.error(`Error ${context}:`, error)
    lastError.value = approvalErrorMessage(error)
    return null
  }

  /** Llama un RPC y devuelve `null` (con `lastError`) si falla. */
  const rpc = async <F extends ApprovalRpcName>(
    fn: F,
    args: ApprovalRpcArgs<F>,
    context: string
  ): Promise<ApprovalRpcReturns<F> | null> => {
    lastError.value = null
    const { data, error } = await supabase.rpc(fn, args)
    if (error) return fail(context, error)
    return data
  }

  const userId = async (): Promise<string | null> => (await useSupabaseUser())?.id ?? null

  return { supabase, lastError, fail, rpc, userId }
}
