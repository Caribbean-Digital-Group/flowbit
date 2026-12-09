import type { Database, Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Alias de dominio del CRM sobre los tipos generados (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia una tabla del CRM, corre `npm run db:types` y TypeScript
 * marcará los usos que haya que ajustar.
 */

/**
 * Colores del pipeline. La base guarda `crm_lead_stage.color` como texto libre;
 * `toCrmStageColor()` (`app/utils/crm.ts`) normaliza el valor al leerlo.
 */
export type CrmStageColor =
  | 'slate'
  | 'sky'
  | 'indigo'
  | 'violet'
  | 'fuchsia'
  | 'rose'
  | 'amber'
  | 'emerald'
  | 'teal'

export type CrmLeadPriority = Database['public']['Enums']['crm_lead_priority']
export type CrmActivityType = Database['public']['Enums']['crm_activity_type']

export type CrmLeadStageRow = Tables<'crm_lead_stage'>
export type CrmLeadStageInsert = TablesInsert<'crm_lead_stage'>
export type CrmLeadStageUpdate = TablesUpdate<'crm_lead_stage'>

export type CrmLeadRow = Tables<'crm_lead'>
export type CrmLeadInsert = TablesInsert<'crm_lead'>
export type CrmLeadUpdate = TablesUpdate<'crm_lead'>

export type CrmLostReasonRow = Tables<'crm_lost_reason'>
export type CrmLostReasonInsert = TablesInsert<'crm_lost_reason'>
export type CrmLostReasonUpdate = TablesUpdate<'crm_lost_reason'>

export type CrmLeadView = Tables<'v_crm_leads'>
