import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  employeeErrorMessage,
  toEmployeePrivate,
  toEmployeeRow,
  toEmployeeStatus,
  toEmployeeView,
  toEmployeeViews,
  toInfonavitDiscountType,
  toNumberOrNull,
  validateEmployeePrivate,
  validateEmployeeWork
} from '../../app/utils/employee'

const validPrivate = {
  curp: 'GOMA900101HDFRRN09',
  nss: '12345678901',
  bank_clabe: '012345678901234567',
  cfdi_tax_zip: '06600'
}

describe('validateEmployeePrivate', () => {
  it('acepta datos válidos y campos vacíos', () => {
    expect(validateEmployeePrivate(validPrivate)).toBeNull()
    expect(validateEmployeePrivate({ curp: '', nss: '', bank_clabe: '', cfdi_tax_zip: '' })).toBeNull()
  })

  it('acepta una CURP en minúsculas porque se guarda en mayúsculas', () => {
    expect(validateEmployeePrivate({ ...validPrivate, curp: 'goma900101hdfrrn09' })).toBeNull()
  })

  it('rechaza cada campo con formato inválido', () => {
    expect(validateEmployeePrivate({ ...validPrivate, curp: 'ABC' })).toContain('CURP')
    expect(validateEmployeePrivate({ ...validPrivate, nss: '123' })).toContain('NSS')
    expect(validateEmployeePrivate({ ...validPrivate, bank_clabe: '123' })).toContain('CLABE')
    expect(validateEmployeePrivate({ ...validPrivate, cfdi_tax_zip: '1234' })).toContain('código postal')
  })
})

describe('validateEmployeeWork', () => {
  it('exige fecha de baja cuando el empleado está dado de baja', () => {
    expect(validateEmployeeWork({ status: 'terminated', hire_date: '', termination_date: '' })).toContain('fecha de baja')
  })

  it('rechaza una baja anterior al ingreso', () => {
    expect(validateEmployeeWork({ status: 'terminated', hire_date: '2026-02-01', termination_date: '2026-01-01' })).toContain('anterior')
  })

  it('acepta un empleado activo sin fechas', () => {
    expect(validateEmployeeWork({ status: 'active', hire_date: '', termination_date: '' })).toBeNull()
  })
})

describe('toNumberOrNull', () => {
  it('convierte el valor del input y respeta el cero', () => {
    expect(toNumberOrNull('1500.50')).toBe(1500.5)
    expect(toNumberOrNull(0)).toBe(0)
    expect(toNumberOrNull('')).toBeNull()
    expect(toNumberOrNull('abc')).toBeNull()
  })
})

describe('employeeErrorMessage', () => {
  it('traduce los errores conocidos', () => {
    expect(employeeErrorMessage({ message: 'x', code: '42501' })).toContain('administradores')
    expect(employeeErrorMessage({ message: 'duplicate key "uq_employee_number"' })).toContain('número')
    expect(employeeErrorMessage({ message: 'This contact is already an employee of the company' })).toContain('ya es empleado')
  })

  it('no expone el mensaje técnico de un error desconocido', () => {
    expect(employeeErrorMessage({ message: 'relation does not exist' })).not.toContain('relation')
  })
})

const viewRow = (overrides: Partial<Tables<'v_employees'>> = {}): Tables<'v_employees'> => ({
  id: 'emp-1',
  company_id: 'co-1',
  partner_id: 'pa-1',
  employee_number: 'E-001',
  job_title: 'Cajera',
  department_id: 'dep-1',
  manager_id: null,
  work_email: 'ana@empresa.mx',
  work_phone: null,
  work_location: null,
  work_schedule_id: 'ws-1',
  hire_date: '2026-01-15',
  termination_date: null,
  status: 'active',
  active: true,
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
  created_by: null,
  updated_by: null,
  partner_name: 'Ana Gómez',
  partner_email: 'ana@correo.mx',
  partner_phone: null,
  partner_mobile: '5512345678',
  partner_avatar_url: null,
  department_name: 'Ventas',
  manager_name: null,
  work_schedule_name: 'Matutino',
  ...overrides
})

describe('toEmployeeStatus', () => {
  it('reconoce la baja y trata cualquier otro valor como activo', () => {
    expect(toEmployeeStatus('terminated')).toBe('terminated')
    expect(toEmployeeStatus('active')).toBe('active')
    expect(toEmployeeStatus('desconocido')).toBe('active')
    expect(toEmployeeStatus(null)).toBe('active')
  })
})

describe('toInfonavitDiscountType', () => {
  it('acepta los tipos válidos y usa «none» para el resto', () => {
    for (const type of ['none', 'percentage', 'fixed', 'factor'] as const) {
      expect(toInfonavitDiscountType(type)).toBe(type)
    }
    expect(toInfonavitDiscountType('vsm')).toBe('none')
    expect(toInfonavitDiscountType(undefined)).toBe('none')
  })
})

describe('toEmployeeView', () => {
  it('conserva las columnas de la vista y estrecha el estado', () => {
    const employee = toEmployeeView(viewRow({ status: 'terminated', termination_date: '2026-06-30' }))
    expect(employee).not.toBeNull()
    expect(employee?.id).toBe('emp-1')
    expect(employee?.status).toBe('terminated')
    expect(employee?.partner_name).toBe('Ana Gómez')
    expect(employee?.work_schedule_name).toBe('Matutino')
    expect(employee?.termination_date).toBe('2026-06-30')
  })

  it('devuelve null si faltan las llaves de la tabla base', () => {
    expect(toEmployeeView(viewRow({ id: null }))).toBeNull()
    expect(toEmployeeView(viewRow({ company_id: null }))).toBeNull()
    expect(toEmployeeView(viewRow({ partner_id: null }))).toBeNull()
  })

  it('el listado descarta las filas incompletas sin perder el orden', () => {
    const rows = [viewRow({ id: 'a' }), viewRow({ id: null }), viewRow({ id: 'b' })]
    expect(toEmployeeViews(rows).map(e => e.id)).toEqual(['a', 'b'])
  })
})

describe('toEmployeeRow', () => {
  it('estrecha el estado de la fila de employee', () => {
    const { partner_name: _n, partner_email: _e, partner_phone: _p, partner_mobile: _m, partner_avatar_url: _a,
      department_name: _d, manager_name: _mn, work_schedule_name: _w, ...base } = viewRow({ status: 'raro' })
    const row: Tables<'employee'> = { ...base, id: 'emp-1', company_id: 'co-1', partner_id: 'pa-1', status: 'raro' }
    expect(toEmployeeRow(row).status).toBe('active')
  })
})

describe('toEmployeePrivate', () => {
  it('estrecha el tipo de descuento INFONAVIT', () => {
    const row = { infonavit_discount_type: 'factor', curp: null } as unknown as Tables<'employee_private'>
    expect(toEmployeePrivate(row).infonavit_discount_type).toBe('factor')
    const unknownType = { infonavit_discount_type: 'otro' } as unknown as Tables<'employee_private'>
    expect(toEmployeePrivate(unknownType).infonavit_discount_type).toBe('none')
  })
})
