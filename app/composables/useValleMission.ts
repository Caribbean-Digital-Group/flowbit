import type { SupabaseClient } from '@supabase/supabase-js'
import type { ValleMissionDatabase, ValleMissionRow, ValleMissionStatus } from '~/types/valle.types'
import type { MissionFormData } from '~/utils/valle/missions'

export interface MissionResult {
  mission: ValleMissionRow | null
  /** Mensaje listo para mostrar si la base rechazó la operación. */
  errorMessage: string | null
}

/**
 * Misiones de Valle Bit. La tabla es de solo lectura (RLS: equipo de la empresa);
 * crear, editar y cambiar de estado van por RPC, que es donde se validan los permisos.
 */
export const useValleMission = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<ValleMissionDatabase>

  /** `true` si la migración de misiones aún no está aplicada. */
  const isUnavailable = ref(false)

  // 42P01 tabla inexistente · PGRST205 tabla fuera del caché · 42883/PGRST202 función inexistente
  const isMissingSchema = (code: string | undefined): boolean =>
    code === '42P01' || code === 'PGRST205' || code === '42883' || code === 'PGRST202'

  /** Misiones abiertas de la empresa. */
  const getOpenByCompany = async (companyId: string): Promise<ValleMissionRow[]> => {
    if (!companyId) return []
    const { data, error } = await supabase
      .from('valle_mission')
      .select('*')
      .eq('company_id', companyId)
      .eq('active', true)
      .eq('status', 'open')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(200)

    if (error) {
      isUnavailable.value = isMissingSchema(error.code)
      if (!isUnavailable.value) console.error('Error fetching Valle Bit missions:', error)
      return []
    }
    isUnavailable.value = false
    return data ?? []
  }

  /** Misiones abiertas asignadas a una persona: lo que va a su agenda y a su campana. */
  const getAssignedOpen = async (companyId: string, partnerId: string): Promise<ValleMissionRow[]> => {
    if (!companyId || !partnerId) return []
    const { data, error } = await supabase
      .from('valle_mission')
      .select('*')
      .eq('company_id', companyId)
      .eq('assignee_partner_id', partnerId)
      .eq('active', true)
      .eq('status', 'open')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true })
      .limit(100)

    if (error) {
      if (!isMissingSchema(error.code)) console.error('Error fetching assigned Valle Bit missions:', error)
      return []
    }
    return data ?? []
  }

  const call = async (fn: string, args: Record<string, unknown>, context: string): Promise<MissionResult> => {
    const { data, error } = await supabase.rpc(fn as never, args as never) as {
      data: ValleMissionRow | null
      error: { message: string; code?: string } | null
    }
    if (error) {
      if (isMissingSchema(error.code)) {
        isUnavailable.value = true
        return { mission: null, errorMessage: 'Las misiones aún no están disponibles en esta empresa.' }
      }
      console.error(`Error ${context}:`, error)
      // Los RPC redactan sus mensajes en español para mostrarse tal cual.
      return { mission: null, errorMessage: error.message || 'No se pudo completar la operación.' }
    }
    return { mission: data, errorMessage: null }
  }

  const formArgs = (form: MissionFormData) => ({
    p_title: form.title.trim(),
    p_description: form.description.trim() || null,
    p_assignee_partner_id: form.assigneePartnerId || null,
    p_due_date: form.dueDate || null,
    p_difficulty: form.difficulty
  })

  const create = (companyId: string, form: MissionFormData): Promise<MissionResult> =>
    call('valle_create_mission', { p_company_id: companyId, ...formArgs(form) }, 'creating Valle Bit mission')

  const update = (missionId: string, form: MissionFormData): Promise<MissionResult> =>
    call('valle_update_mission', { p_mission_id: missionId, ...formArgs(form) }, 'updating Valle Bit mission')

  const setStatus = (missionId: string, status: ValleMissionStatus): Promise<MissionResult> =>
    call('valle_set_mission_status', { p_mission_id: missionId, p_status: status }, 'changing Valle Bit mission status')

  return { isUnavailable, getOpenByCompany, getAssignedOpen, create, update, setStatus }
}
