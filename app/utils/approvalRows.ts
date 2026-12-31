/**
 * Normalización de las filas del motor de aprobaciones leídas de Supabase (TRY-96).
 *
 * Modos, estados y tipos son texto con un CHECK en la base, y los tipos
 * generados los exponen como `string`. El esquema de campos, las condiciones,
 * los valores capturados y las plantillas son `jsonb`. Aquí se validan al leer
 * para que formularios y pantallas trabajen con tipos conocidos.
 *
 * Si la base devolviera un valor desconocido (una migración nueva antes de
 * actualizar el cliente), se usa el valor más conservador: un nivel exige a
 * todos sus aprobadores, una aprobación desconocida queda cancelada (no se
 * ofrece decidirla) y la escalación solo recuerda.
 */

import type { Json, Tables } from '../../types/database.types'
import type { TableRow } from '../../types/rows.types'
import type {
  ApprovalCategoryRow,
  ApprovalCondition,
  ApprovalConditionOp,
  ApprovalConditionRule,
  ApprovalFieldDefinition,
  ApprovalFieldType,
  ApprovalFieldValues,
  ApprovalFlowStepApproverRow,
  ApprovalFlowStepRow,
  ApprovalPriority,
  ApprovalRequestApproverRow,
  ApprovalRequestEventRow,
  ApprovalRequestRow,
  ApprovalRequestStepRow,
  ApprovalRequestTemplateRow,
  ApprovalRequestViewRow,
  ApprovalSettingsRow,
  ApprovalTemplatePayload
} from '../../types/approval.types'
import {
  APPROVAL_APPROVER_KIND_LABELS,
  APPROVAL_APPROVER_STATUS_LABELS,
  APPROVAL_CONDITION_OP_LABELS,
  APPROVAL_ESCALATION_LABELS,
  APPROVAL_FIELD_TYPE_LABELS,
  APPROVAL_PRIORITY_LABELS,
  APPROVAL_STEP_MODE_LABELS,
  APPROVAL_STEP_STATUS_LABELS
} from './approvals'

type JsonObject = { [key: string]: Json | undefined }

/** Devuelve `value` si es una de las claves de `labels` (el catálogo de la unión); si no, `fallback`. */
const pickKey = <K extends string>(labels: Record<K, string>, value: unknown, fallback: K): K =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value) ? value as K : fallback

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const optionalString = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

// ─── JSON con forma conocida ────────────────────────────────────────────────

/** Esquema de campos de una categoría. Descarta las entradas sin `key` o `label`. */
export const parseApprovalFieldSchema = (value: Json | null | undefined): ApprovalFieldDefinition[] => {
  if (!Array.isArray(value)) return []
  const fields: ApprovalFieldDefinition[] = []
  for (const item of value) {
    if (!isObject(item) || typeof item.key !== 'string' || typeof item.label !== 'string') continue
    const field: ApprovalFieldDefinition = {
      key: item.key,
      label: item.label,
      type: pickKey<ApprovalFieldType>(APPROVAL_FIELD_TYPE_LABELS, item.type, 'text')
    }
    if (typeof item.required === 'boolean') field.required = item.required
    if (Array.isArray(item.options)) field.options = item.options.filter((o): o is string => typeof o === 'string')
    const help = optionalString(item.help)
    if (help !== undefined) field.help = help
    fields.push(field)
  }
  return fields
}

const parseRuleValue = (value: Json | undefined): ApprovalConditionRule['value'] => {
  if (typeof value === 'string' || typeof value === 'number' || value === null) return value
  if (Array.isArray(value)) return value.filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
  return undefined
}

/** Condición de un nivel. `null` si no tiene la forma `{ match, rules }`. */
export const parseApprovalCondition = (value: Json | null | undefined): ApprovalCondition | null => {
  if (!isObject(value) || !Array.isArray(value.rules)) return null
  const rules: ApprovalConditionRule[] = []
  for (const item of value.rules) {
    if (!isObject(item) || typeof item.field !== 'string') continue
    if (typeof item.op !== 'string' || !Object.prototype.hasOwnProperty.call(APPROVAL_CONDITION_OP_LABELS, item.op)) continue
    const rule: ApprovalConditionRule = { field: item.field, op: item.op as ApprovalConditionOp }
    const ruleValue = parseRuleValue(item.value)
    if (ruleValue !== undefined) rule.value = ruleValue
    rules.push(rule)
  }
  return { match: value.match === 'any' ? 'any' : 'all', rules }
}

/** Valores capturados en el formulario dinámico. Descarta los que no son escalares ni rangos. */
export const parseApprovalFieldValues = (value: Json | null | undefined): ApprovalFieldValues => {
  if (!isObject(value)) return {}
  const values: ApprovalFieldValues = {}
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean' || raw === null) {
      values[key] = raw
    } else if (isObject(raw)) {
      const range: { from?: string; to?: string } = {}
      const from = optionalString(raw.from)
      const to = optionalString(raw.to)
      if (from !== undefined) range.from = from
      if (to !== undefined) range.to = to
      values[key] = range
    }
  }
  return values
}

const toNumberOrNull = (value: Json | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** Contenido de una plantilla de solicitud. Conserva solo las claves conocidas. */
export const parseApprovalTemplatePayload = (value: Json | null | undefined): ApprovalTemplatePayload => {
  if (!isObject(value)) return {}
  const payload: ApprovalTemplatePayload = {}
  const title = optionalString(value.title)
  if (title !== undefined) payload.title = title
  if (typeof value.description === 'string' || value.description === null) payload.description = value.description
  if ('amount' in value) payload.amount = toNumberOrNull(value.amount)
  const currency = optionalString(value.currency)
  if (currency !== undefined) payload.currency = currency
  if (value.priority !== undefined) payload.priority = pickKey<ApprovalPriority>(APPROVAL_PRIORITY_LABELS, value.priority, 'normal')
  if (value.field_values !== undefined) payload.field_values = parseApprovalFieldValues(value.field_values)
  if (Array.isArray(value.lines)) {
    payload.lines = value.lines.filter(isObject).map(line => ({
      concept: typeof line.concept === 'string' ? line.concept : '',
      quantity: toNumberOrNull(line.quantity) ?? 0,
      unit_price: toNumberOrNull(line.unit_price) ?? 0
    }))
  }
  if (typeof value.assigned_approval_manager_id === 'string' || value.assigned_approval_manager_id === null) {
    payload.assigned_approval_manager_id = value.assigned_approval_manager_id
  }
  return payload
}

// ─── Filas ──────────────────────────────────────────────────────────────────

export const toApprovalSettingsRow = (row: Tables<'approval_settings'>): ApprovalSettingsRow => ({
  ...row,
  self_approval_fallback: row.self_approval_fallback === 'owners' ? 'owners' : 'next_level',
  escalation_action: pickKey(APPROVAL_ESCALATION_LABELS, row.escalation_action, 'remind')
})

export const toApprovalCategoryRow = (row: Tables<'approval_category'>): ApprovalCategoryRow => ({
  ...row,
  field_schema: parseApprovalFieldSchema(row.field_schema)
})

export const toApprovalFlowStepRow = (row: Tables<'approval_flow_step'>): ApprovalFlowStepRow => ({
  ...row,
  mode: pickKey(APPROVAL_STEP_MODE_LABELS, row.mode, 'all'),
  condition: parseApprovalCondition(row.condition)
})

export const toApprovalFlowStepApproverRow = (row: Tables<'approval_flow_step_approver'>): ApprovalFlowStepApproverRow => ({
  ...row,
  kind: pickKey(APPROVAL_APPROVER_KIND_LABELS, row.kind, 'owners')
})

export const toApprovalRequestRow = (row: TableRow<'approval_request'>): ApprovalRequestRow => ({
  ...row,
  priority: pickKey(APPROVAL_PRIORITY_LABELS, row.priority, 'normal'),
  field_values: parseApprovalFieldValues(row.field_values)
})

export const toApprovalRequestViewRow = (
  row: ApprovalRequestViewRowBase
): ApprovalRequestViewRow => ({
  ...row,
  priority: row.priority === null ? null : pickKey(APPROVAL_PRIORITY_LABELS, row.priority, 'normal')
})

type ApprovalRequestViewRowBase = Omit<ApprovalRequestViewRow, 'priority'> & { priority: string | null }

export const toApprovalRequestStepRow = (row: Tables<'approval_request_step'>): ApprovalRequestStepRow => ({
  ...row,
  mode: pickKey(APPROVAL_STEP_MODE_LABELS, row.mode, 'all'),
  status: pickKey(APPROVAL_STEP_STATUS_LABELS, row.status, 'waiting')
})

export const toApprovalRequestApproverRow = (row: Tables<'approval_request_approver'>): ApprovalRequestApproverRow => ({
  ...row,
  status: pickKey(APPROVAL_APPROVER_STATUS_LABELS, row.status, 'cancelled')
})

export const toApprovalRequestEventRow = (row: Tables<'approval_request_event'>): ApprovalRequestEventRow => ({
  ...row,
  payload: isObject(row.payload) ? row.payload : {}
})

export const toApprovalRequestTemplateRow = (row: Tables<'approval_request_template'>): ApprovalRequestTemplateRow => ({
  ...row,
  payload: parseApprovalTemplatePayload(row.payload),
  recurrence: row.recurrence === 'weekly' || row.recurrence === 'monthly' ? row.recurrence : null
})
