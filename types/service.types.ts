import type { Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Alias de dominio del módulo de Servicios (contratos con cobro recurrente) sobre
 * los tipos generados (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Solo se
 * estrechan el estado (del servicio y de sus cargos) y la periodicidad, que la base guarda como `text` con un
 * CHECK. Las filas se normalizan al leerlas con `toServiceContractRow()` y
 * `toServiceTypeRow()` (`app/utils/serviceContract.ts`).
 *
 * Solo tipos: las constantes viven en `app/utils/serviceContract.ts`.
 */

/** Estado del servicio. Solo cambia por RPC (`activate_service_contract`…). */
export type ServiceContractStatus = 'draft' | 'active' | 'paused' | 'ended' | 'cancelled'

/** Unidad de la periodicidad; `billing_interval` dice cada cuántas se cobra. */
export type ServiceBillingPeriod = 'weekly' | 'monthly' | 'yearly'

export type ServiceTypeRow = Omit<Tables<'service_type'>, 'default_billing_period'> & {
  default_billing_period: ServiceBillingPeriod
}
export type ServiceTypeInsert = TablesInsert<'service_type'>
export type ServiceTypeUpdate = TablesUpdate<'service_type'>

export type ServiceContractRow = Omit<Tables<'service_contract'>, 'status' | 'billing_period'> & {
  status: ServiceContractStatus
  billing_period: ServiceBillingPeriod
}
export type ServiceContractInsert = TablesInsert<'service_contract'>
export type ServiceContractUpdate = TablesUpdate<'service_contract'>

export type ServiceContractLineRow = Tables<'service_contract_line'>
export type ServiceContractLineInsert = TablesInsert<'service_contract_line'>
export type ServiceContractLineUpdate = TablesUpdate<'service_contract_line'>

export type ServiceContractEventRow = Tables<'service_contract_event'>

/** Estado del cargo de un periodo: `cancelled` cuando su orden se canceló o se borró. */
export type ServiceChargeStatus = 'generated' | 'cancelled'

export type ServiceContractChargeRow = Omit<Tables<'service_contract_charge'>, 'status'> & {
  status: ServiceChargeStatus
}
