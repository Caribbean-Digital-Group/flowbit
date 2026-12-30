import { describe, expect, it } from 'vitest'
import {
  buildMatchIndex,
  describeMatchReasons,
  findSimilarPartners,
  findDuplicateGroups,
  mergeBlockerMessage,
  normalizeName,
  normalizePhone,
  normalizeVat,
  toMergePreview,
  type DuplicateCandidate
} from '../../app/utils/partnerDuplicates'

const partner = (id: string, overrides: Partial<DuplicateCandidate> = {}): DuplicateCandidate => ({
  id, name: `Contacto ${id}`, display_name: null, email: null, phone: null, mobile: null, vat: null,
  company_type: 'person', user_id: null, active: true, created_at: `2026-01-0${id.length}T00:00:00Z`,
  ...overrides
})

const ids = (partners: DuplicateCandidate[]) => findDuplicateGroups(partners).map(g => g.partners.map(p => p.id))

describe('normalización', () => {
  it('ignora acentos, signos y forma legal en el nombre', () => {
    expect(normalizeName('Café del Centro, S.A. de C.V.')).toBe('cafe del centro')
    expect(normalizeName('CAFE DEL CENTRO')).toBe('cafe del centro')
    expect(normalizeName('Taller Ruiz S. de R.L. de C.V.')).toBe('taller ruiz')
  })

  it('no deja vacío un nombre que parece forma legal ni corta palabras', () => {
    expect(normalizeName('SA')).toBe('sa')
    expect(normalizeName('Casa Musa')).toBe('casa musa')
  })

  it('compara teléfonos por sus últimos 10 dígitos', () => {
    expect(normalizePhone('+52 (55) 1234-5678')).toBe('5512345678')
    expect(normalizePhone('123')).toBe('')
  })

  it('descarta los RFC genéricos del SAT', () => {
    expect(normalizeVat('xaxx-010101-000')).toBe('')
    expect(normalizeVat('abc 010203 xy1')).toBe('ABC010203XY1')
  })
})

describe('findDuplicateGroups', () => {
  it('agrupa por correo, RFC, teléfono y nombre, con sus motivos', () => {
    const groups = findDuplicateGroups([
      partner('a', { name: 'Ana', email: 'ana@x.mx' }),
      partner('b', { name: 'Ana López', email: ' ANA@x.mx ' }),
      partner('c', { name: 'Otro' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ key: 'a|b', reasons: ['email'] })
  })

  it('encadena coincidencias distintas en un solo grupo', () => {
    const groups = findDuplicateGroups([
      partner('a', { name: 'Sol', email: 's@x.mx' }),
      partner('b', { name: 'Luna', email: 's@x.mx', phone: '5512345678' }),
      partner('c', { name: 'Mar', mobile: '+525512345678' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.reasons).toEqual(['email', 'phone'])
    expect(groups[0]!.partners).toHaveLength(3)
  })

  it('no une a una persona con su empresa por RFC o teléfono', () => {
    expect(ids([
      partner('a', { name: 'Ana', vat: 'ABC010203XY1', phone: '5512345678' }),
      partner('b', { name: 'Sol', vat: 'ABC010203XY1', phone: '5512345678', company_type: 'company' })
    ])).toEqual([])
  })

  it('no une clientes por el RFC de público en general', () => {
    expect(ids([
      partner('a', { name: 'Ana', vat: 'XAXX010101000' }),
      partner('b', { name: 'Sol', vat: 'XAXX010101000' })
    ])).toEqual([])
  })

  it('ignora archivados y contactos sin datos', () => {
    expect(ids([
      partner('a', { name: 'Ana' }),
      partner('b', { name: 'Ana', active: false }),
      partner('c', { name: '—' }),
      partner('d', { name: '...' })
    ])).toEqual([])
  })

  it('no cuenta como coincidencia que un contacto repita su propio teléfono', () => {
    expect(ids([partner('a', { phone: '5512345678', mobile: '5512345678' })])).toEqual([])
  })

  it('sugiere conservar al que tiene cuenta, luego al más completo y al más antiguo', () => {
    const base = { name: 'Ana' }
    expect(ids([
      partner('old', { ...base, created_at: '2026-01-01T00:00:00Z' }),
      partner('new', { ...base, created_at: '2026-02-01T00:00:00Z' }),
      partner('full', { ...base, email: 'a@x.mx', created_at: '2026-03-01T00:00:00Z' }),
      partner('user', { ...base, user_id: 'u', created_at: '2026-04-01T00:00:00Z' })
    ])).toEqual([['user', 'full', 'old', 'new']])
  })

  it('pone primero las coincidencias más seguras', () => {
    expect(findDuplicateGroups([
      partner('a', { name: 'Ana' }), partner('b', { name: 'ana' }),
      partner('c', { name: 'Zoe', email: 'z@x.mx' }), partner('d', { name: 'Zoé R', email: 'z@x.mx' })
    ]).map(g => g.reasons[0])).toEqual(['email', 'name'])
  })
})

describe('toMergePreview', () => {
  it('lista solo lo que se mueve, en singular o plural', () => {
    expect(toMergePreview({ blocker: null, moved: { sales: 3, purchases: 0, expenses: 1 } })).toEqual({
      blocker: null,
      moved: ['3 órdenes de venta', '1 gasto']
    })
  })

  it('traduce el motivo de bloqueo, aunque sea desconocido', () => {
    expect(toMergePreview({ blocker: 'source_is_employee', moved: {} })?.blocker).toContain('empleado')
    expect(mergeBlockerMessage('algo_nuevo')).toBe('Estos contactos no se pueden fusionar.')
    expect(mergeBlockerMessage(null)).toBeNull()
  })

  it('rechaza respuestas con otra forma', () => {
    expect(toMergePreview(null)).toBeNull()
    expect(toMergePreview([])).toBeNull()
    expect(toMergePreview({ blocker: null })).toBeNull()
  })
})

describe('aviso al capturar (TRY-153)', () => {
  const contacts = [
    { name: 'Café del Sol SA de CV', email: 'Hola@Cafe.test', phone: '+52 55 1234 5678', mobile: null, vat: 'CSO010101AB1', company_type: 'company' as const },
    { name: 'Ana Ruiz', email: null, phone: null, mobile: '55 9999 0000', vat: null, company_type: 'person' as const }
  ]
  const index = buildMatchIndex(contacts)

  it('encuentra por correo, teléfono, RFC y nombre, con el dato más seguro primero', () => {
    const [match] = findSimilarPartners(index, { name: 'cafe del sol', email: 'hola@cafe.test', phone: '5512345678', vat: 'cso-010101-ab1' })
    expect(match?.partner.name).toBe('Café del Sol SA de CV')
    expect(match?.reasons).toEqual(['email', 'vat', 'phone', 'name'])
    expect(describeMatchReasons(match!.reasons)).toBe('mismo correo, mismo RFC, mismo teléfono y mismo nombre')
  })

  it('sin tipo compara contra personas y empresas; con tipo, solo contra el suyo', () => {
    expect(findSimilarPartners(index, { phone: '5512345678' })).toHaveLength(1)
    expect(findSimilarPartners(index, { phone: '5512345678', company_type: 'person' })).toEqual([])
  })

  it('no avisa con un formulario vacío ni con datos incompletos', () => {
    expect(findSimilarPartners(index, { name: '', email: '', phone: '55 12', vat: '' })).toEqual([])
    expect(findSimilarPartners(index, { name: 'Ana' })).toEqual([])
  })

  it('respeta el límite de resultados', () => {
    const many = buildMatchIndex(Array.from({ length: 5000 }, () => ({ name: 'Ana Ruiz' })))
    expect(findSimilarPartners(many, { name: 'ana ruiz' })).toHaveLength(3)
  })
})
