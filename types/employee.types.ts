import type { Tables, TablesInsert, TablesUpdate } from './database.types'

/**
 * Alias de dominio del módulo de Empleados sobre los tipos generados
 * (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia `employee`, `employee_department`, `employee_private` o la
 * vista `v_employees`, corre `npm run db:types` y TypeScript marcará los usos
 * que haya que ajustar.
 *
 * Solo se estrechan dos columnas que la base guarda como `text` con un CHECK:
 * `employee.status` e `employee_private.infonavit_discount_type`. Las filas se
 * normalizan al leerlas con `toEmployeeRow()`, `toEmployeeView()` y
 * `toEmployeePrivate()` (`app/utils/employee.ts`).
 */

/** Estado laboral. La base guarda `employee.status` como `text` (CHECK active/terminated). */
export type EmployeeStatus = 'active' | 'terminated'

/** Tipo de descuento del crédito INFONAVIT (`employee_private.infonavit_discount_type`). */
export type InfonavitDiscountType = 'none' | 'percentage' | 'fixed' | 'factor'

// ─── employee_department ────────────────────────────────────────────────────

export type EmployeeDepartmentRow = Tables<'employee_department'>
export type EmployeeDepartmentInsert = TablesInsert<'employee_department'>
export type EmployeeDepartmentUpdate = TablesUpdate<'employee_department'>

// ─── employee ───────────────────────────────────────────────────────────────

export type EmployeeRow = Omit<Tables<'employee'>, 'status'> & { status: EmployeeStatus }

/** Campos editables del expediente. Empresa y contacto no cambian después del alta. */
export type EmployeeUpdate = Omit<TablesUpdate<'employee'>, 'id' | 'company_id' | 'partner_id' | 'status'> & {
  status?: EmployeeStatus
}

/** Columnas que `v_employees` agrega desde el contacto, el departamento y el horario. */
type EmployeeViewExtras = Pick<
  Tables<'v_employees'>,
  | 'partner_name'
  | 'partner_email'
  | 'partner_phone'
  | 'partner_mobile'
  | 'partner_avatar_url'
  | 'department_name'
  | 'manager_name'
  | 'work_schedule_name'
>

/** Fila de `v_employees` ya normalizada: las llaves de la tabla base no son nulas. */
export type EmployeeViewRow = EmployeeRow & EmployeeViewExtras

// ─── employee_private ───────────────────────────────────────────────────────

export type EmployeePrivateRow = Omit<Tables<'employee_private'>, 'infonavit_discount_type'> & {
  infonavit_discount_type: InfonavitDiscountType
}

export type EmployeePrivateUpdate = Omit<
  TablesUpdate<'employee_private'>,
  'id' | 'company_id' | 'employee_id' | 'infonavit_discount_type'
> & {
  infonavit_discount_type?: InfonavitDiscountType
}

// ─── Alta (RPC register_employee) ───────────────────────────────────────────

/** Datos del alta que acepta el RPC `register_employee` (`p_employee`). */
export type EmployeeRegistration = Pick<
  EmployeeUpdate,
  | 'employee_number'
  | 'job_title'
  | 'department_id'
  | 'manager_id'
  | 'work_email'
  | 'work_phone'
  | 'work_location'
  | 'hire_date'
>

/** Datos del contacto que se crea junto con el empleado (`p_partner`). */
export type EmployeeNewContact = {
  name: string
  email: string
  phone: string
  vat: string
}
