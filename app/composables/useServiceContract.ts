import type { Tables } from '~/types/database.types'
import type {
  ServiceContractChargeRow,
  ServiceContractEventRow,
  ServiceContractInsert,
  ServiceContractLineInsert,
  ServiceContractLineRow,
  ServiceContractLineUpdate,
  ServiceContractRow,
  ServiceContractUpdate
} from '~/types/service.types'

type PartnerName = Pick<Tables<'partner'>, 'id' | 'name' | 'display_name'>

/** Servicio con los nombres que muestran el listado y la ficha. */
export type ServiceContractView = ServiceContractRow & {
  partner: PartnerName | null
  salesperson: PartnerName | null
  service_type: Pick<Tables<'service_type'>, 'id' | 'name' | 'color'> | null
}

export type ServiceContractLineView = ServiceContractLineRow & {
  product: Pick<Tables<'product'>, 'id' | 'name' | 'display_name' | 'is_rate'> | null
}

export type ServiceContractEventView = ServiceContractEventRow & {
  actor: PartnerName | null
}

/** Lo que la ficha muestra de la orden de un cargo o de una orden ligada a mano. */
export type ServiceOrderSummary = Pick<
  Tables<'order'>,
  'id' | 'name' | 'order_state' | 'order_date' | 'payment_status' | 'is_paid' | 'amount_total' | 'amount_paid' | 'payment_due_date'
>

/** Cargo de un periodo con su orden (`null` si la orden se borró). */
export type ServiceContractChargeView = ServiceContractChargeRow & {
  order: ServiceOrderSummary | null
}

/** Servicio al que se puede ligar una orden. */
export type ServiceContractOption = Pick<ServiceContractRow, 'id' | 'name' | 'contract_number' | 'status' | 'partner_id'>

/** Resultado de una acción del ciclo de vida. `error` trae el mensaje de la base, ya en español. */
export interface ServiceContractActionResult {
  contract: ServiceContractRow | null
  error: string | null
}

const ORDER_SUMMARY_SELECT = 'id, name, order_state, order_date, payment_status, is_paid, amount_total, amount_paid, payment_due_date'

const CONTRACT_SELECT = '*, partner:partner_id(id, name, display_name), salesperson:salesperson_partner_id(id, name, display_name), service_type:service_type_id(id, name, color)'

const ACTION_FALLBACK_ERROR = 'No se pudo completar la acción. Intenta de nuevo.'

/**
 * Servicios: contratos de un cliente con cobro recurrente (TRY-169).
 *
 * - Todo el equipo lee; un miembro crea y edita sus borradores; owner/admin, todo (RLS).
 * - `status` y `next_charge_date` no se escriben aquí: cambian con las acciones
 *   (`activate`, `pause`, `resume`, `renew`, `cancel`), que son RPC solo para owner/admin.
 * - La tarifa base de un servicio activo se cambia con `changeRate`.
 * - Los cargos (`service_contract_charge`) solo se leen: los genera la base cada periodo (TRY-170).
 *   Owner/admin adelantan el pendiente con `generateCharges` y rehacen uno cancelado con `regenerateCharge`.
 * Cálculo puro (periodos, importes) en `app/utils/serviceContract.ts`.
 */
export const useServiceContract = () => {
  const supabase = useSupabase()

  // ---------------------------------------------------------------------------
  // Servicios
  // ---------------------------------------------------------------------------

  const getByCompany = async (
    companyId: string,
    options: { includeArchived?: boolean } = {}
  ): Promise<ServiceContractView[]> => {
    if (!companyId) return []
    const { data, error } = await fetchAllRows((from, to) => {
      let query = supabase.from('service_contract').select(CONTRACT_SELECT).eq('company_id', companyId)
      if (!options.includeArchived) query = query.eq('active', true)
      return query.order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to)
    })
    if (error) { console.error('Error fetching service contracts:', error); return [] }
    return data.map(toServiceContractRow)
  }

  const getById = async (id: string, companyId: string): Promise<ServiceContractView | null> => {
    if (!id || !companyId) return null
    const { data, error } = await supabase
      .from('service_contract')
      .select(CONTRACT_SELECT)
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) { console.error('Error fetching service contract:', error); return null }
    return data ? toServiceContractRow(data) : null
  }

  /** Servicios que nacieron de un lead (TRY-171). */
  const getByLead = async (companyId: string, leadId: string): Promise<ServiceContractView[]> => {
    if (!companyId || !leadId) return []
    const { data, error } = await supabase
      .from('service_contract')
      .select(CONTRACT_SELECT)
      .eq('company_id', companyId)
      .eq('lead_id', leadId)
      .eq('active', true)
      .order('created_at', { ascending: false })
    if (error) { console.error('Error fetching service contracts by lead:', error); return [] }
    return (data ?? []).map(toServiceContractRow)
  }

  /** Servicios de un cliente, para la tarjeta de su ficha. */
  const getByPartner = async (companyId: string, partnerId: string): Promise<ServiceContractView[]> => {
    if (!companyId || !partnerId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract')
        .select(CONTRACT_SELECT)
        .eq('company_id', companyId)
        .eq('partner_id', partnerId)
        .eq('active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service contracts by partner:', error); return [] }
    return data.map(toServiceContractRow)
  }

  /**
   * ¿La empresa usa Servicios? Con un tipo de servicio o un contrato basta. Decide si al ganar un
   * lead se ofrece crear el servicio: a quien no usa el módulo no se le interrumpe.
   */
  const isInUse = async (companyId: string): Promise<boolean> => {
    if (!companyId) return false
    const [types, contracts] = await Promise.all([
      supabase.from('service_type').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('active', true),
      supabase.from('service_contract').select('id', { count: 'exact', head: true }).eq('company_id', companyId)
    ])
    if (types.error || contracts.error) {
      console.error('Error checking services usage:', types.error ?? contracts.error)
      return false
    }
    return (types.count ?? 0) + (contracts.count ?? 0) > 0
  }

  /** El servicio nace en borrador y, si no se indica vendedor, a nombre de quien lo crea (lo fija la base). */
  const create = async (
    companyId: string,
    payload: Omit<ServiceContractInsert, 'company_id'>
  ): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase
      .from('service_contract')
      .insert({ ...payload, company_id: companyId })
      .select()
      .single()
    if (error) {
      console.error('Error creating service contract:', error)
      return { contract: null, error: error.code === '23505' ? 'Ya existe un servicio con ese número de contrato.' : error.message }
    }
    return { contract: toServiceContractRow(data), error: null }
  }

  const update = async (
    id: string,
    companyId: string,
    updates: ServiceContractUpdate
  ): Promise<ServiceContractActionResult> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('service_contract')
      .update({ ...updates, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .maybeSingle()
    if (error) {
      console.error('Error updating service contract:', error)
      return { contract: null, error: error.code === '23505' ? 'Ya existe un servicio con ese número de contrato.' : error.message }
    }
    // Sin fila y sin error: el RLS no dejó editar (un miembro sobre un servicio que ya no es su borrador).
    if (!data) return { contract: null, error: 'No tienes permiso para editar este servicio.' }
    return { contract: toServiceContractRow(data), error: null }
  }

  /** Soft-delete. La base no deja archivar un servicio activo o pausado: primero se cancela. */
  const setActive = async (id: string, companyId: string, active: boolean): Promise<string | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('service_contract')
      .update({ active, updated_by: user?.id ?? null })
      .eq('id', id)
      .eq('company_id', companyId)
      .select('id')
      .maybeSingle()
    if (error) { console.error('Error changing service contract state:', error); return error.message }
    return data ? null : 'No tienes permiso para archivar este servicio.'
  }

  // ---------------------------------------------------------------------------
  // Conceptos (tarifa base y cargos extra)
  // ---------------------------------------------------------------------------

  const getLines = async (contractId: string): Promise<ServiceContractLineView[]> => {
    if (!contractId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract_line')
        .select('*, product:product_id(id, name, display_name, is_rate)')
        .eq('service_contract_id', contractId)
        .eq('active', true)
        .order('is_base_rate', { ascending: false })
        .order('sequence', { ascending: true })
        .order('valid_from', { ascending: true, nullsFirst: true })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service contract lines:', error); return [] }
    return data
  }

  /** Tarifa base vigente de cada servicio de la empresa, para el listado. */
  const getBaseRatesByCompany = async (companyId: string): Promise<Record<string, ServiceContractLineRow>> => {
    if (!companyId) return {}
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract_line')
        .select('*')
        .eq('company_id', companyId)
        .eq('active', true)
        .eq('is_base_rate', true)
        .is('valid_to', null)
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service base rates:', error); return {} }
    return Object.fromEntries(data.map(line => [line.service_contract_id, line]))
  }

  // `company_id` lo toma un trigger del servicio; se manda el del servicio para cumplir el tipo.
  const addLine = async (
    companyId: string,
    payload: Omit<ServiceContractLineInsert, 'company_id'>
  ): Promise<string | null> => {
    const { error } = await supabase.from('service_contract_line').insert({ ...payload, company_id: companyId })
    if (error) { console.error('Error adding service contract line:', error); return error.message }
    return null
  }

  const updateLine = async (id: string, updates: ServiceContractLineUpdate): Promise<string | null> => {
    const { data, error } = await supabase
      .from('service_contract_line')
      .update(updates)
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (error) { console.error('Error updating service contract line:', error); return error.message }
    return data ? null : 'No tienes permiso para modificar este concepto.'
  }

  /** Soft-delete del concepto. */
  const removeLine = (id: string): Promise<string | null> => updateLine(id, { active: false })

  // ---------------------------------------------------------------------------
  // Historial
  // ---------------------------------------------------------------------------

  const getEvents = async (contractId: string): Promise<ServiceContractEventView[]> => {
    if (!contractId) return []
    const { data, error } = await supabase
      .from('service_contract_event')
      .select('*, actor:actor_partner_id(id, name, display_name)')
      .eq('service_contract_id', contractId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(200)
    if (error) { console.error('Error fetching service contract events:', error); return [] }
    return data ?? []
  }

  // ---------------------------------------------------------------------------
  // Cargos por periodo y órdenes del servicio
  // ---------------------------------------------------------------------------

  const getCharges = async (contractId: string): Promise<ServiceContractChargeView[]> => {
    if (!contractId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('service_contract_charge')
        .select(`*, order:order_id(${ORDER_SUMMARY_SELECT})`)
        .eq('service_contract_id', contractId)
        .eq('active', true)
        .order('period_start', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service contract charges:', error); return [] }
    return data.map(toServiceContractChargeRow)
  }

  /** Órdenes ligadas al servicio: las de sus cargos y las que alguien ligó a mano. */
  const getOrders = async (contractId: string, companyId: string): Promise<ServiceOrderSummary[]> => {
    if (!contractId || !companyId) return []
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from('order')
        .select(ORDER_SUMMARY_SELECT)
        .eq('company_id', companyId)
        .eq('service_contract_id', contractId)
        .eq('active', true)
        .order('order_date', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (error) { console.error('Error fetching service contract orders:', error); return [] }
    return data
  }

  /** «Generar ahora»: crea las órdenes de los periodos que ya iniciaron. Solo owner/admin. */
  const generateCharges = async (id: string): Promise<{ result: ServiceChargeRunResult | null; error: string | null }> => {
    const { data, error } = await supabase.rpc('generate_service_contract_charge', { p_id: id })
    if (error) {
      console.error('Error generating service contract charges:', error)
      return { result: null, error: error.message || ACTION_FALLBACK_ERROR }
    }
    return { result: toServiceChargeRunResult(data), error: null }
  }

  /** Vuelve a crear la orden de un cargo cancelado, con la tarifa vigente en su periodo. Solo owner/admin. */
  const regenerateCharge = async (chargeId: string): Promise<string | null> => {
    const { error } = await supabase.rpc('regenerate_service_contract_charge', { p_charge_id: chargeId })
    if (error) {
      console.error('Error regenerating service contract charge:', error)
      return error.message || ACTION_FALLBACK_ERROR
    }
    return null
  }

  /**
   * Ingreso recurrente mensual, servicios por vencer y cargos por revisar (TRY-172).
   * Con `salespersonPartnerId`, «por vencer» y «por revisar» se limitan a los servicios de esa persona.
   */
  const getSummary = async (
    companyId: string,
    options: { salespersonPartnerId?: string | null } = {}
  ): Promise<ServiceContractSummary> => {
    if (!companyId) return emptyServiceContractSummary()
    const { data, error } = await supabase.rpc('service_contract_summary', {
      p_company_id: companyId,
      p_today: localDateKey(),
      ...(options.salespersonPartnerId ? { p_salesperson_partner_id: options.salespersonPartnerId } : {})
    })
    if (error) { console.error('Error fetching service contract summary:', error); return emptyServiceContractSummary() }
    return toServiceContractSummary(data)
  }

  /** Servicio de una orden y si la orden es un cargo recurrente (entonces no se desliga). */
  const getOrderLink = async (
    orderId: string,
    companyId: string
  ): Promise<{ contract: ServiceContractOption | null; isCharge: boolean } | null> => {
    if (!orderId || !companyId) return null
    const { data, error } = await supabase
      .from('order')
      .select('service_contract_id, service_contract:service_contract_id(id, name, contract_number, status, partner_id)')
      .eq('id', orderId)
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) { console.error('Error fetching order service link:', error); return null }
    if (!data?.service_contract) return { contract: null, isCharge: false }
    const { count, error: chargeError } = await supabase
      .from('service_contract_charge')
      .select('id', { count: 'exact', head: true })
      .eq('order_id', orderId)
    if (chargeError) console.error('Error fetching order service charge:', chargeError)
    const contract = data.service_contract
    return {
      contract: { ...contract, status: isServiceContractStatus(contract.status) ? contract.status : SERVICE_CONTRACT_STATUS_FALLBACK },
      // Si no se pudo saber, se trata como cargo: la base tampoco dejaría desligarla.
      isCharge: chargeError ? true : (count ?? 0) > 0
    }
  }

  /** Servicios vigentes de un cliente, para ligar una orden a mano. */
  const getLinkableByPartner = async (companyId: string, partnerId: string): Promise<ServiceContractOption[]> => {
    if (!companyId || !partnerId) return []
    const { data, error } = await supabase
      .from('service_contract')
      .select('id, name, contract_number, status, partner_id')
      .eq('company_id', companyId)
      .eq('partner_id', partnerId)
      .eq('active', true)
      .in('status', ['draft', 'active', 'paused'])
      .order('contract_number', { ascending: true })
      .order('id', { ascending: true })
      .limit(200)
    if (error) { console.error('Error fetching linkable service contracts:', error); return [] }
    return (data ?? []).map(row => ({
      ...row,
      status: isServiceContractStatus(row.status) ? row.status : SERVICE_CONTRACT_STATUS_FALLBACK
    }))
  }

  /** Liga una orden de venta a un servicio, o la desliga con `null`. */
  const setOrderLink = async (orderId: string, companyId: string, contractId: string | null): Promise<string | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('order')
      .update({ service_contract_id: contractId, updated_by: user?.id ?? null })
      .eq('id', orderId)
      .eq('company_id', companyId)
      .select('id')
      .maybeSingle()
    if (error) { console.error('Error linking order to service contract:', error); return error.message }
    return data ? null : 'No tienes permiso para modificar esta orden.'
  }

  // ---------------------------------------------------------------------------
  // Ciclo de vida (RPC, solo owner/admin)
  // ---------------------------------------------------------------------------

  const toResult = (
    data: Tables<'service_contract'> | null,
    error: { message: string } | null,
    label: string
  ): ServiceContractActionResult => {
    if (error || !data) {
      if (error) console.error(`Error ${label}:`, error)
      return { contract: null, error: error?.message || ACTION_FALLBACK_ERROR }
    }
    return { contract: toServiceContractRow(data), error: null }
  }

  const activate = async (id: string): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('activate_service_contract', { p_id: id })
    return toResult(data, error, 'activating service contract')
  }

  /** Cambia la tarifa base desde `effectiveDate`; aplica a los periodos que inician ese día o después. */
  const changeRate = async (
    id: string,
    params: { unitPrice: number; effectiveDate: string; productId?: string | null; note?: string }
  ): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('change_service_contract_rate', {
      p_id: id,
      p_unit_price: params.unitPrice,
      p_effective_date: params.effectiveDate,
      p_product_id: params.productId ?? undefined,
      p_note: params.note?.trim() || undefined
    })
    return toResult(data, error, 'changing service contract rate')
  }

  const pause = async (id: string, note?: string): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('pause_service_contract', { p_id: id, p_note: note?.trim() || undefined })
    return toResult(data, error, 'pausing service contract')
  }

  const resume = async (id: string, note?: string): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('resume_service_contract', { p_id: id, p_note: note?.trim() || undefined })
    return toResult(data, error, 'resuming service contract')
  }

  const renew = async (id: string, newEndDate: string, note?: string): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('renew_service_contract', {
      p_id: id,
      p_new_end_date: newEndDate,
      p_note: note?.trim() || undefined
    })
    return toResult(data, error, 'renewing service contract')
  }

  const cancel = async (id: string, reason: string): Promise<ServiceContractActionResult> => {
    const { data, error } = await supabase.rpc('cancel_service_contract', { p_id: id, p_reason: reason })
    return toResult(data, error, 'cancelling service contract')
  }

  return {
    getByCompany,
    getById,
    getByLead,
    getByPartner,
    isInUse,
    create,
    update,
    setActive,
    getLines,
    getBaseRatesByCompany,
    addLine,
    updateLine,
    removeLine,
    getEvents,
    getCharges,
    getOrders,
    generateCharges,
    regenerateCharge,
    getSummary,
    getOrderLink,
    getLinkableByPartner,
    setOrderLink,
    activate,
    changeRate,
    pause,
    resume,
    renew,
    cancel
  }
}
