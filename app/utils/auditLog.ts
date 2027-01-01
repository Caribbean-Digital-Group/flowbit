/**
 * Bitácora de auditoría (TRY-24): lectura y presentación de `v_audit_log`.
 *
 * Funciones puras (sin Vue ni Supabase) para convertir cada renglón de la
 * bitácora en algo legible: quién, qué hizo, sobre qué registro y qué campos
 * cambiaron, en español. La base registra los cambios con el trigger
 * `audit_row_change()`; aquí solo se interpretan. Ver docs/audit-log.md.
 */

import type { Json } from '../../types/database.types'
import type { AuditLogViewRow } from '../../types/auditLog.types'

export type AuditAction = 'insert' | 'update' | 'delete'

export const AUDIT_ACTIONS: readonly AuditAction[] = ['insert', 'update', 'delete']

export const isAuditAction = (value: unknown): value is AuditAction =>
  typeof value === 'string' && (AUDIT_ACTIONS as readonly string[]).includes(value)

export interface AuditedTable {
  /** Nombre del registro en singular, para la UI. */
  label: string
  /** Ruta del detalle en el panel, si el registro tiene una propia. */
  route?: (recordId: string) => string
}

/**
 * Tablas con el trigger de auditoría. Debe coincidir con la migración
 * `20261210120000_create_audit_log` (y las que agreguen tablas nuevas).
 */
export const AUDITED_TABLES: Record<string, AuditedTable> = {
  order: { label: 'Orden', route: id => `/admin/orders/${id}` },
  order_payment: { label: 'Pago de orden' },
  product: { label: 'Producto', route: id => `/admin/products/${id}` },
  expense: { label: 'Gasto', route: id => `/admin/expenses/${id}` },
  service_contract: { label: 'Servicio', route: id => `/admin/services/${id}` },
  partner_merge: { label: 'Fusión de contactos' },
  employee_private: { label: 'Datos privados de empleado' },
  hr_salary: { label: 'Salario' },
  payroll_period: { label: 'Periodo de nómina', route: id => `/admin/payroll/${id}` }
}

export const auditTableLabel = (table: string): string => AUDITED_TABLES[table]?.label ?? humanizeField(table)

export const auditRecordRoute = (table: string, recordId: string): string | null =>
  AUDITED_TABLES[table]?.route?.(recordId) ?? null

/** Etiquetas de los campos más comunes. El resto se humaniza desde snake_case. */
export const AUDIT_FIELD_LABELS: Record<string, string> = {
  id: 'ID',
  name: 'Nombre',
  active: 'Activo',
  description: 'Descripción',
  notes: 'Notas',
  reference: 'Referencia',
  amount: 'Importe',
  amount_total: 'Total',
  amount_untaxed: 'Subtotal',
  amount_tax: 'Impuestos',
  amount_paid: 'Pagado',
  amount_refunded: 'Reembolsado',
  balance_due: 'Saldo',
  currency: 'Moneda',
  order_state: 'Estado de la orden',
  order_type: 'Tipo de orden',
  order_date: 'Fecha de la orden',
  partner_id: 'Contacto',
  salesperson_partner_id: 'Vendedor',
  payment_status: 'Estado de pago',
  delivery_status: 'Estado de entrega',
  payment_method_id: 'Método de pago',
  warehouse_id: 'Almacén',
  paid_at: 'Fecha de pago',
  voided_at: 'Anulado el',
  void_reason: 'Motivo de anulación',
  archived_at: 'Archivada el',
  status: 'Estado',
  sale_price: 'Precio de venta',
  cost_price: 'Costo',
  sku: 'SKU',
  barcode: 'Código de barras',
  tax_rate: 'Tasa de impuesto',
  stock_min: 'Existencia mínima',
  stock_max: 'Existencia máxima',
  category_id: 'Categoría',
  expense_date: 'Fecha del gasto',
  monthly_salary: 'Salario mensual',
  daily_salary: 'Salario diario',
  curp: 'CURP',
  nss: 'NSS',
  birth_date: 'Fecha de nacimiento',
  bank_name: 'Banco',
  bank_clabe: 'CLABE',
  bank_account: 'Cuenta bancaria',
  hr_notes: 'Notas de RR. HH.',
  emergency_contact_phone: 'Teléfono de emergencia',
  date_start: 'Fecha de inicio',
  date_end: 'Fecha de fin',
  total_net: 'Neto',
  total_perceptions: 'Percepciones',
  total_deductions: 'Deducciones',
  total_employer_cost: 'Costo patronal'
}

/** `bank_clabe` → «Bank clabe». Respaldo para campos sin etiqueta propia. */
export const humanizeField = (field: string): string => {
  const text = field.replace(/_id$/, '').replace(/_/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : field
}

export const auditFieldLabel = (field: string): string => AUDIT_FIELD_LABELS[field] ?? humanizeField(field)

const numberFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 4 })
const MAX_VALUE_LENGTH = 120

/** Valor de un campo como texto corto para la UI. */
export const formatAuditValue = (value: Json | undefined): string => {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (typeof value === 'number') return numberFormat.format(value)
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH - 1)}…` : text
}

export interface AuditFieldChange {
  field: string
  label: string
  /** `redacted`: dato protegido, se sabe que cambió pero no su valor. */
  redacted: boolean
  oldValue: string
  newValue: string
}

const isJsonObject = (value: Json | undefined): value is { [key: string]: Json | undefined } =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Convierte el JSON `changes` en una lista ordenada por etiqueta. */
export const parseAuditChanges = (changes: Json | null | undefined): AuditFieldChange[] => {
  if (!isJsonObject(changes)) return []
  const list: AuditFieldChange[] = []
  for (const [field, raw] of Object.entries(changes)) {
    if (!isJsonObject(raw)) continue
    const redacted = raw['redacted'] === true
    list.push({
      field,
      label: auditFieldLabel(field),
      redacted,
      oldValue: redacted ? 'Protegido' : formatAuditValue(raw['old']),
      newValue: redacted ? 'Protegido' : formatAuditValue(raw['new'])
    })
  }
  return list.sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))
}

export interface AuditEntry {
  id: string
  tableName: string
  tableLabel: string
  recordId: string
  recordLabel: string | null
  recordRoute: string | null
  action: AuditAction
  /** «Creó», «Modificó», «Archivó», «Restauró» o «Eliminó». */
  actionLabel: string
  actorName: string
  /** `true` cuando no hubo usuario: webhook, tarea programada o proceso interno. */
  isSystem: boolean
  createdAt: string
  changes: AuditFieldChange[]
}

const ACTION_LABELS: Record<AuditAction, string> = {
  insert: 'Creó',
  update: 'Modificó',
  delete: 'Eliminó'
}

/** Archivar y restaurar son cambios de `active`; se nombran como lo ve el usuario. */
const resolveActionLabel = (action: AuditAction, changes: Json | null): string => {
  if (action === 'update' && isJsonObject(changes) && isJsonObject(changes['active'])) {
    const next = changes['active']['new']
    if (next === false) return 'Archivó'
    if (next === true) return 'Restauró'
  }
  return ACTION_LABELS[action]
}

/** Renglón de `v_audit_log` listo para la UI, o `null` si llega incompleto. */
export const toAuditEntry = (row: AuditLogViewRow): AuditEntry | null => {
  if (!row.id || !row.table_name || !row.record_id || !row.created_at) return null
  if (!isAuditAction(row.action)) return null
  const isSystem = !row.actor_id
  return {
    id: row.id,
    tableName: row.table_name,
    tableLabel: auditTableLabel(row.table_name),
    recordId: row.record_id,
    recordLabel: row.record_label?.trim() || null,
    recordRoute: row.action === 'delete' ? null : auditRecordRoute(row.table_name, row.record_id),
    action: row.action,
    actionLabel: resolveActionLabel(row.action, row.changes),
    actorName: isSystem ? 'Sistema' : (row.actor_name?.trim() || 'Usuario'),
    isSystem,
    createdAt: row.created_at,
    changes: row.action === 'insert' ? [] : parseAuditChanges(row.changes)
  }
}

export const toAuditEntries = (rows: AuditLogViewRow[]): AuditEntry[] =>
  rows.map(toAuditEntry).filter((entry): entry is AuditEntry => entry !== null)

/** «Ana archivó Producto Café molido». */
export const describeAuditEntry = (entry: AuditEntry): string => {
  const subject = entry.recordLabel ? `${entry.tableLabel} ${entry.recordLabel}` : entry.tableLabel
  return `${entry.actorName} ${entry.actionLabel.toLowerCase()} ${subject}`
}
