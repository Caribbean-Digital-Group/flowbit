import type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.types'
import type { TableRow } from './rows.types'

/**
 * Tipos del motor de aprobaciones sobre los tipos generados (`database.types.ts`).
 *
 * Las columnas salen siempre de `Tables<'approval_…'>`. Aquí solo se estrechan
 * las que en la base son texto con un CHECK (modos, estados, tipos) y los JSON
 * con forma conocida (esquema de campos, condiciones, valores, plantillas). Las
 * filas leídas de Supabase se normalizan con los `to…Row` de
 * `app/utils/approvalRows.ts` (TRY-96).
 *
 * Solo tipos: las constantes viven en `app/utils/approvals.ts`.
 */

// ─── Catálogos ──────────────────────────────────────────────────────────────

export type ApprovalRequestStatus =
  | 'draft' | 'published' | 'approved' | 'rejected' | 'cancelled' | 'returned' | 'expired'
export type ApprovalSelfApprovalFallback = 'next_level' | 'owners'
export type ApprovalTemplateRecurrence = 'weekly' | 'monthly'
export type ApprovalPriority = 'low' | 'normal' | 'high' | 'urgent'
export type ApprovalStepMode = 'any' | 'all' | 'quorum'
export type ApprovalStepStatus = 'waiting' | 'active' | 'approved' | 'rejected' | 'skipped' | 'cancelled'
export type ApprovalApproverStatus =
  | 'pending' | 'approved' | 'rejected' | 'revoked' | 'skipped' | 'reassigned' | 'informed' | 'cancelled'
export type ApprovalApproverKind =
  | 'manager' | 'category_managers' | 'owners' | 'direct_manager' | 'manager_chain' | 'department_manager'
export type ApprovalEscalationAction = 'remind' | 'escalate_manager' | 'escalate_owners' | 'auto_approve' | 'auto_reject'
export type ApprovalFieldType =
  | 'text' | 'textarea' | 'number' | 'money' | 'date' | 'daterange' | 'select' | 'partner' | 'employee' | 'product'
export type ApprovalConditionOp =
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'in' | 'not_in' | 'contains' | 'empty' | 'not_empty'

export type ApprovalFieldDefinition = {
  key: string
  label: string
  type: ApprovalFieldType
  required?: boolean
  options?: string[]
  help?: string
}

export type ApprovalConditionRule = {
  field: string
  op: ApprovalConditionOp
  value?: string | number | Array<string | number> | null
}

export type ApprovalCondition = {
  match: 'all' | 'any'
  rules: ApprovalConditionRule[]
}

export type ApprovalFieldValues = Record<string, string | number | boolean | null | { from?: string; to?: string }>

// ─── Configuración ──────────────────────────────────────────────────────────

/**
 * Reemplaza columnas del tipo generado por su forma tipada. Con `&` a secas, una columna
 * `Json` quedaría como `Json & T` y TypeScript no podría iterarla ni copiarla.
 */
type Override<T, U> = Omit<T, keyof U> & U

export type ApprovalSettingsRow = Override<Tables<'approval_settings'>, {
  self_approval_fallback: ApprovalSelfApprovalFallback
  escalation_action: ApprovalEscalationAction
}>
export type ApprovalSettingsInsert = TablesInsert<'approval_settings'>
export type ApprovalSettingsUpdate = TablesUpdate<'approval_settings'>

export type ApprovalCategoryRow = Override<Tables<'approval_category'>, { field_schema: ApprovalFieldDefinition[] }>
export type ApprovalCategoryInsert = TablesInsert<'approval_category'>
export type ApprovalCategoryUpdate = TablesUpdate<'approval_category'>

export type ApprovalManagerRow = Tables<'approval_manager'>
export type ApprovalManagerCategoryRow = Tables<'approval_manager_category'>

export type ApprovalFlowRow = Tables<'approval_flow'>

export type ApprovalFlowStepRow = Override<Tables<'approval_flow_step'>, {
  mode: ApprovalStepMode
  condition: ApprovalCondition | null
}>

export type ApprovalFlowStepApproverRow = Override<Tables<'approval_flow_step_approver'>, { kind: ApprovalApproverKind }>

export type ApprovalRejectionReasonRow = Tables<'approval_rejection_reason'>
export type ApprovalDelegationRow = Tables<'approval_delegation'>

// ─── Solicitudes ────────────────────────────────────────────────────────────

export type ApprovalRequestRow = Override<TableRow<'approval_request'>, {
  priority: ApprovalPriority
  field_values: ApprovalFieldValues
}>
export type ApprovalRequestInsert = TablesInsert<'approval_request'>
export type ApprovalRequestUpdate = TablesUpdate<'approval_request'>

export type ApprovalRequestLineRow = Tables<'approval_request_line'>
export type ApprovalRequestLineInsert = TablesInsert<'approval_request_line'>

export type ApprovalRequestStepRow = Override<Tables<'approval_request_step'>, {
  mode: ApprovalStepMode
  status: ApprovalStepStatus
}>

export type ApprovalRequestApproverRow = Override<Tables<'approval_request_approver'>, { status: ApprovalApproverStatus }>

export type ApprovalRequestEventRow = Override<Tables<'approval_request_event'>, {
  payload: { [key: string]: Json | undefined }
}>

export type ApprovalRequestCommentRow = Tables<'approval_request_comment'>
export type ApprovalRequestAttachmentRow = Tables<'approval_request_attachment'>
export type ApprovalActivityRow = Tables<'approval_activity'>

export type ApprovalTemplatePayload = {
  title?: string
  description?: string | null
  amount?: number | null
  currency?: string
  priority?: ApprovalPriority
  field_values?: ApprovalFieldValues
  lines?: Array<{ concept: string; quantity: number; unit_price: number }>
  assigned_approval_manager_id?: string | null
}

export type ApprovalRequestTemplateRow = Override<Tables<'approval_request_template'>, {
  payload: ApprovalTemplatePayload
  recurrence: ApprovalTemplateRecurrence | null
}>

// ─── Vistas ─────────────────────────────────────────────────────────────────

export type ApprovalRequestViewRow = Override<Database['public']['Views']['v_approval_requests']['Row'], {
  priority: ApprovalPriority | null
}>

export type ApprovalMyPendingRow = Database['public']['Views']['v_approval_my_pending']['Row']

// ─── Respuestas JSON de los RPC ─────────────────────────────────────────────

export interface ApprovalPlanApprover {
  partner_id: string
  name: string | null
  resolved_via: string
  delegated_from?: string | null
  delegated_from_name?: string | null
}

export interface ApprovalPlanStep {
  sequence: number
  name: string
  mode: ApprovalStepMode
  quorum: number | null
  informative: boolean
  sla_days: number | null
  flow_step_id: string | null
  skipped?: boolean
  note?: string | null
  approvers: ApprovalPlanApprover[]
}

export interface ApprovalInsights {
  requester_average: number | null
  requester_approved_count: number
  previous: Array<{ id: string; request_number: number; title: string; status: ApprovalRequestStatus; amount: number | null; currency: string; created_at: string }>
  duplicates: Array<{ id: string; request_number: number; title: string; status: ApprovalRequestStatus }>
  flags: Array<{ code: string; message: string }>
  chain: { ok: boolean; events: number; broken_at_seq?: number; last_hash?: string | null }
}

export interface ApprovalBulkResult {
  id: string
  ok: boolean
  error?: string
}

export interface ApprovalDashboard {
  summary: {
    created: number
    approved: number
    rejected: number
    pending: number
    returned: number
    overdue: number
    amount_approved: number
    avg_resolution_hours: number | null
  }
  by_category: Array<{ category: string; total: number; approved: number; rejected: number; pending: number; amount_approved: number; avg_hours: number | null }>
  approvers: Array<{ partner_id: string; name: string; pending: number; decided: number; avg_response_hours: number | null }>
  by_level: Array<{ step: string; completed: number; avg_hours: number | null }>
  monthly: Array<{ month: string; created: number; approved: number; rejected: number; avg_hours: number | null }>
  by_requester: Array<{ name: string; count: number; amount: number }>
  by_department: Array<{ department: string; count: number; amount: number }>
  compliance: {
    forced: Array<{ id: string; request_number: number; title: string; status: ApprovalRequestStatus; by: string | null; note: string | null; at: string }>
    auto_approved: number
    ad_hoc_steps: number
    reassignments: number
    escalations: number
    active_delegations: Array<{ from: string; to: string; category: string | null; starts_on: string | null; ends_on: string | null }>
    flow_changes: Array<{ flow: string; version: number; updated_at: string }>
  }
}

export interface ApprovalImportReport {
  flows: number
  categories: number
  skipped_approvers: Array<{ flow: string; step: string; manager_email: string | null }>
}
