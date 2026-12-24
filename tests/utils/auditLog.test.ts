import { describe, expect, it } from 'vitest'
import type { AuditLogViewRow } from '../../types/auditLog.types'
import {
  auditFieldLabel,
  auditRecordRoute,
  describeAuditEntry,
  formatAuditValue,
  humanizeField,
  parseAuditChanges,
  toAuditEntries,
  toAuditEntry
} from '../../app/utils/auditLog'

const row = (overrides: Partial<AuditLogViewRow> = {}): AuditLogViewRow => ({
  id: 'a1',
  company_id: 'c1',
  table_name: 'product',
  record_id: 'p1',
  record_label: 'Café molido',
  action: 'update',
  changes: { name: { old: 'Café', new: 'Café molido' } },
  actor_id: 'u1',
  created_at: '2026-12-10T10:00:00Z',
  actor_name: 'Ana Admin',
  ...overrides
})

describe('toAuditEntry', () => {
  it('interpreta un cambio con quién, qué y la ruta del registro', () => {
    const entry = toAuditEntry(row())
    expect(entry).toMatchObject({
      tableLabel: 'Producto',
      actionLabel: 'Modificó',
      actorName: 'Ana Admin',
      isSystem: false,
      recordRoute: '/admin/products/p1'
    })
    expect(entry?.changes).toEqual([
      { field: 'name', label: 'Nombre', redacted: false, oldValue: 'Café', newValue: 'Café molido' }
    ])
  })

  it('nombra «Sistema» a los cambios sin usuario', () => {
    const entry = toAuditEntry(row({ actor_id: null, actor_name: null }))
    expect(entry?.actorName).toBe('Sistema')
    expect(entry?.isSystem).toBe(true)
  })

  it('usa «Usuario» si no se pudo resolver el nombre', () => {
    expect(toAuditEntry(row({ actor_name: '  ' }))?.actorName).toBe('Usuario')
  })

  it('llama «Archivó» y «Restauró» a los cambios de active', () => {
    expect(toAuditEntry(row({ changes: { active: { old: true, new: false } } }))?.actionLabel).toBe('Archivó')
    expect(toAuditEntry(row({ changes: { active: { old: false, new: true } } }))?.actionLabel).toBe('Restauró')
  })

  it('no enlaza registros borrados ni lista campos en un alta', () => {
    expect(toAuditEntry(row({ action: 'delete' }))?.recordRoute).toBeNull()
    expect(toAuditEntry(row({ action: 'insert', changes: null }))?.changes).toEqual([])
  })

  it('descarta renglones incompletos o con una acción desconocida', () => {
    expect(toAuditEntry(row({ id: null }))).toBeNull()
    expect(toAuditEntry(row({ action: 'truncate' }))).toBeNull()
    expect(toAuditEntries([row(), row({ record_id: null }), row({ id: 'a2' })]).map(e => e.id)).toEqual(['a1', 'a2'])
  })
})

describe('parseAuditChanges', () => {
  it('muestra los datos protegidos sin su valor', () => {
    const changes = parseAuditChanges({ curp: { redacted: true }, bank_name: { old: null, new: 'Banco X' } })
    expect(changes).toEqual([
      { field: 'bank_name', label: 'Banco', redacted: false, oldValue: '—', newValue: 'Banco X' },
      { field: 'curp', label: 'CURP', redacted: true, oldValue: 'Protegido', newValue: 'Protegido' }
    ])
  })

  it('ignora JSON que no tiene la forma esperada', () => {
    expect(parseAuditChanges(null)).toEqual([])
    expect(parseAuditChanges(['x'])).toEqual([])
    expect(parseAuditChanges({ name: 'sin old/new' })).toEqual([])
  })
})

describe('formatAuditValue', () => {
  it('da formato legible a cada tipo', () => {
    expect(formatAuditValue(null)).toBe('—')
    expect(formatAuditValue(undefined)).toBe('—')
    expect(formatAuditValue(true)).toBe('Sí')
    expect(formatAuditValue(false)).toBe('No')
    expect(formatAuditValue(1234.5)).toBe('1,234.5')
    expect(formatAuditValue({ a: 1 })).toBe('{"a":1}')
  })

  it('recorta textos largos', () => {
    const text = formatAuditValue('x'.repeat(300))
    expect(text.length).toBe(120)
    expect(text.endsWith('…')).toBe(true)
  })
})

describe('etiquetas y rutas', () => {
  it('humaniza campos sin etiqueta propia', () => {
    expect(humanizeField('cfdi_contract_type')).toBe('Cfdi contract type')
    expect(humanizeField('employee_id')).toBe('Employee')
    expect(auditFieldLabel('amount_total')).toBe('Total')
  })

  it('solo enlaza tablas con detalle propio', () => {
    expect(auditRecordRoute('order', 'o1')).toBe('/admin/orders/o1')
    expect(auditRecordRoute('hr_salary', 's1')).toBeNull()
    expect(auditRecordRoute('desconocida', 'x')).toBeNull()
  })

  it('resume el cambio en una frase', () => {
    const entry = toAuditEntry(row({ changes: { active: { old: true, new: false } } }))
    expect(entry && describeAuditEntry(entry)).toBe('Ana Admin archivó Producto Café molido')
  })
})
