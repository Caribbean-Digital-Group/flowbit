import type { ServiceTypeInsert, ServiceTypeRow, ServiceTypeUpdate } from '~/types/service.types'

/**
 * Catálogo de tipos de servicio (TRY-169). Lo lee todo el equipo; solo owner/admin
 * lo escribe (lo impone el RLS).
 */
export const useServiceType = () => {
  const supabase = useSupabase()

  const getByCompany = async (
    companyId: string,
    options: { includeArchived?: boolean } = {}
  ): Promise<ServiceTypeRow[]> => {
    if (!companyId) return []
    const { data, error } = await fetchAllRows((from, to) => {
      let query = supabase.from('service_type').select('*').eq('company_id', companyId)
      if (!options.includeArchived) query = query.eq('active', true)
      return query.order('name', { ascending: true }).order('id', { ascending: true }).range(from, to)
    })
    if (error) { console.error('Error fetching service types:', error); return [] }
    return data.map(toServiceTypeRow)
  }

  const getById = async (id: string, companyId: string): Promise<ServiceTypeRow | null> => {
    if (!id || !companyId) return null
    const { data, error } = await supabase
      .from('service_type')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) { console.error('Error fetching service type:', error); return null }
    return data ? toServiceTypeRow(data) : null
  }

  const create = async (
    companyId: string,
    payload: Omit<ServiceTypeInsert, 'company_id'>
  ): Promise<ServiceTypeRow | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('service_type')
      .insert({ ...payload, company_id: companyId, created_by: user?.id ?? null, updated_by: user?.id ?? null })
      .select()
      .single()
    if (error) { console.error('Error creating service type:', error); return null }
    return toServiceTypeRow(data)
  }

  const update = async (id: string, companyId: string, updates: ServiceTypeUpdate): Promise<ServiceTypeRow | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('service_type')
      .update({ ...updates, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()
    if (error) { console.error('Error updating service type:', error); return null }
    return toServiceTypeRow(data)
  }

  /** Soft-delete: el tipo sale de los selectores; los servicios que ya lo usan lo conservan. */
  const setActive = async (id: string, companyId: string, active: boolean): Promise<boolean> => {
    const user = await useSupabaseUser()
    const { error } = await supabase
      .from('service_type')
      .update({ active, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
    if (error) { console.error('Error changing service type state:', error); return false }
    return true
  }

  return { getByCompany, getById, create, update, setActive }
}
