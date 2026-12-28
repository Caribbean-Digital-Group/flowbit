import type { PostgrestError } from '@supabase/supabase-js'
import type { Tables } from '~/types/database.types'
import type { ValleMissionRow, ValleMissionStatus } from '~/types/valle.types'
import type { MissionFormData } from '~/utils/valle/missions'
import { toValleMission } from '~/utils/valle/missions'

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
  const supabase = useSupabase()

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
    return (data ?? []).map(toValleMission)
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
    return (data ?? []).map(toValleMission)
  }

  /** Resultado común de los RPC de misiones, que devuelven la fila escrita. */
  const toResult = (
    data: Tables<'valle_mission'> | null,
    error: PostgrestError | null,
    context: string
  ): MissionResult => {
    if (error) {
      if (isMissingSchema(error.code)) {
        isUnavailable.value = true
        return { mission: null, errorMessage: 'Las misiones aún no están disponibles en esta empresa.' }
      }
      console.error(`Error ${context}:`, error)
      // Los RPC redactan sus mensajes en español para mostrarse tal cual.
      return { mission: null, errorMessage: error.message || 'No se pudo completar la operación.' }
    }
    return { mission: data ? toValleMission(data) : null, errorMessage: null }
  }

  // Los argumentos opcionales se omiten (`undefined`) en lugar de enviar `null`:
  // en la base su DEFAULT es NULL, así que el resultado es el mismo.
  const formArgs = (form: MissionFormData) => ({
    p_title: form.title.trim(),
    p_description: form.description.trim() || undefined,
    p_assignee_partner_id: form.assigneePartnerId || undefined,
    p_due_date: form.dueDate || undefined,
    p_difficulty: form.difficulty
  })

  const create = async (companyId: string, form: MissionFormData): Promise<MissionResult> => {
    const { data, error } = await supabase.rpc('valle_create_mission', { p_company_id: companyId, ...formArgs(form) })
    return toResult(data, error, 'creating Valle Bit mission')
  }

  const update = async (missionId: string, form: MissionFormData): Promise<MissionResult> => {
    const { data, error } = await supabase.rpc('valle_update_mission', { p_mission_id: missionId, ...formArgs(form) })
    return toResult(data, error, 'updating Valle Bit mission')
  }

  const setStatus = async (missionId: string, status: ValleMissionStatus): Promise<MissionResult> => {
    const { data, error } = await supabase.rpc('valle_set_mission_status', { p_mission_id: missionId, p_status: status })
    return toResult(data, error, 'changing Valle Bit mission status')
  }

  return { isUnavailable, getOpenByCompany, getAssignedOpen, create, update, setStatus }
}
