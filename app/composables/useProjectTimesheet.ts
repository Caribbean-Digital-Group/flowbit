import type { Tables, TablesUpdate } from '~/types/database.types'
import { fetchAllRows } from '~/utils/pagination'

export type ProjectTimesheetRow = Tables<'project_timesheet'>

/** Datos que captura el formulario rápido «Registrar horas». */
export interface TimesheetEntryInput {
  task_id: string
  /** Proyecto de la tarea. La base lo vuelve a tomar de la tarea; no se confía en este valor. */
  project_id: string
  /** Persona que trabajó. Un member solo puede registrar sus propias horas (RLS). */
  partner_id: string
  work_date: string
  hours: number
  description?: string | null
  billable?: boolean
}

export type TimesheetEntryUpdate = Pick<
  TablesUpdate<'project_timesheet'>,
  'task_id' | 'work_date' | 'hours' | 'description' | 'billable'
>

/**
 * Registro de horas sobre tareas de proyecto (TRY-46).
 *
 * - RLS: cada persona ve y edita sus registros; owner/admin, los de toda la empresa.
 * - `project_id` y `company_id` los fija un trigger a partir de la tarea.
 * - Al guardar o archivar, la base recalcula `project_task.actual_hours`.
 * - Sin borrado: `archive` marca `active = false`.
 * Documentación: `docs/timesheets.md`.
 */
export const useProjectTimesheet = () => {
  const supabase = useSupabase()
  const lastError = ref<string | null>(null)

  const describeError = (error: { message: string; code?: string }): string => {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return 'La base de datos aún no tiene el registro de horas. Aplica las migraciones pendientes con «npm run db:push».'
    }
    if (error.code === '42501') {
      return error.message?.includes('row-level security')
        ? 'Solo puedes registrar o editar tus propias horas.'
        : (error.message?.trim() || 'No tienes permiso para esta acción.')
    }
    if (error.code === '23514') return 'Las horas deben ser mayores a 0 y de máximo 24 por registro.'
    return error.message?.trim() || 'No se pudo completar la operación.'
  }

  const fail = (context: string, error: { message: string; code?: string }): void => {
    console.error(`Error ${context}:`, error)
    lastError.value = describeError(error)
  }

  /** Registros activos de una tarea (los propios, o todos si eres owner/admin). */
  const getByTask = async (taskId: string, companyId: string): Promise<ProjectTimesheetRow[]> => {
    if (!taskId || !companyId) return []
    lastError.value = null

    const { data, error } = await fetchAllRows((from, to) => supabase
      .from('project_timesheet')
      .select('*')
      .eq('company_id', companyId)
      .eq('task_id', taskId)
      .eq('active', true)
      .order('work_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to))

    if (error) { fail('fetching task timesheets', error); return [] }
    return data
  }

  /** Registros activos de un proyecto. */
  const getByProject = async (projectId: string, companyId: string): Promise<ProjectTimesheetRow[]> => {
    if (!projectId || !companyId) return []
    lastError.value = null

    const { data, error } = await fetchAllRows((from, to) => supabase
      .from('project_timesheet')
      .select('*')
      .eq('company_id', companyId)
      .eq('project_id', projectId)
      .eq('active', true)
      .order('work_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to))

    if (error) { fail('fetching project timesheets', error); return [] }
    return data
  }

  /** Registros activos de una persona entre dos fechas (`YYYY-MM-DD`, ambas incluidas). */
  const getByPartnerRange = async (
    companyId: string,
    partnerId: string,
    fromDate: string,
    toDate: string
  ): Promise<ProjectTimesheetRow[]> => {
    if (!companyId || !partnerId || !fromDate || !toDate) return []
    lastError.value = null

    const { data, error } = await fetchAllRows((from, to) => supabase
      .from('project_timesheet')
      .select('*')
      .eq('company_id', companyId)
      .eq('partner_id', partnerId)
      .eq('active', true)
      .gte('work_date', fromDate)
      .lte('work_date', toDate)
      .order('work_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to))

    if (error) { fail('fetching partner timesheets', error); return [] }
    return data
  }

  const create = async (companyId: string, input: TimesheetEntryInput): Promise<ProjectTimesheetRow | null> => {
    if (!companyId) return null
    lastError.value = null
    const user = await useSupabaseUser()

    const { data, error } = await supabase
      .from('project_timesheet')
      .insert({
        company_id: companyId,
        task_id: input.task_id,
        project_id: input.project_id,
        partner_id: input.partner_id,
        work_date: input.work_date,
        hours: input.hours,
        description: input.description?.trim() || null,
        billable: input.billable ?? true,
        created_by: user?.id,
        updated_by: user?.id
      })
      .select()
      .single()

    if (error) { fail('creating timesheet', error); return null }
    return data
  }

  const update = async (
    id: string,
    companyId: string,
    updates: TimesheetEntryUpdate
  ): Promise<ProjectTimesheetRow | null> => {
    if (!id || !companyId) return null
    lastError.value = null
    const user = await useSupabaseUser()

    const payload: TablesUpdate<'project_timesheet'> = { ...updates, updated_by: user?.id }
    if (typeof payload.description === 'string') payload.description = payload.description.trim() || null

    const { data, error } = await supabase
      .from('project_timesheet')
      .update(payload)
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()

    if (error) { fail('updating timesheet', error); return null }
    return data
  }

  /** Archiva un registro: deja de sumar en las horas de la tarea. */
  const archive = async (id: string, companyId: string): Promise<boolean> => {
    if (!id || !companyId) return false
    lastError.value = null
    const user = await useSupabaseUser()

    const { error } = await supabase
      .from('project_timesheet')
      .update({ active: false, updated_by: user?.id })
      .eq('id', id)
      .eq('company_id', companyId)

    if (error) { fail('archiving timesheet', error); return false }
    return true
  }

  return { lastError, getByTask, getByProject, getByPartnerRange, create, update, archive }
}
