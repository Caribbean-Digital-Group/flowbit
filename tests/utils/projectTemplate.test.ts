import { describe, expect, it } from 'vitest'
import {
  buildTemplateTasks,
  shiftTemplateDate,
  templateAnchorDate,
  templateEndDate,
  type TemplateSourceTask
} from '../../app/utils/projectTemplate'

const task = (overrides: Partial<TemplateSourceTask> = {}): TemplateSourceTask => ({
  name: 'Instalar equipo',
  description: 'En sitio',
  status: 'completed',
  priority: 'high',
  responsible_partner_id: 'ana',
  start_date: '2026-03-02',
  due_date: '2026-03-05',
  estimated_hours: 6,
  estimated_cost: 1200,
  order_index: 20,
  ...overrides
})

const options = {
  anchorDate: '2026-03-01',
  newStartDate: '2027-01-10',
  keepResponsibles: true,
  availablePartnerIds: new Set(['ana'])
}

describe('shiftTemplateDate', () => {
  it('cruza meses, años y febrero bisiesto', () => {
    expect(shiftTemplateDate('2026-12-30', '2026-12-01', '2026-12-04')).toBe('2027-01-02')
    expect(shiftTemplateDate('2026-02-28', '2026-02-27', '2028-02-28')).toBe('2028-02-29')
    expect(shiftTemplateDate('2026-03-10', '2026-03-10', '2026-02-28')).toBe('2026-02-28')
  })

  it('devuelve null con fechas vacías o inválidas', () => {
    expect(shiftTemplateDate(null, '2026-01-01', '2026-02-01')).toBeNull()
    expect(shiftTemplateDate('2026-01-05', null, '2026-02-01')).toBeNull()
    expect(shiftTemplateDate('2026-01-05', '2026-01-01', '')).toBeNull()
  })
})

describe('templateAnchorDate', () => {
  it('usa el inicio del proyecto', () => {
    expect(templateAnchorDate({ start_date: '2026-03-01', end_date_estimated: null }, [task()])).toBe('2026-03-01')
  })

  it('sin inicio, usa la fecha más temprana de las tareas no canceladas', () => {
    const tasks = [
      task({ start_date: '2026-01-01', status: 'cancelled' }),
      task({ start_date: null, due_date: '2026-02-20' }),
      task()
    ]
    expect(templateAnchorDate({ start_date: null, end_date_estimated: null }, tasks)).toBe('2026-02-20')
  })

  it('sin ninguna fecha devuelve null', () => {
    expect(templateAnchorDate({ start_date: null, end_date_estimated: null }, [task({ start_date: null, due_date: null })])).toBeNull()
  })
})

describe('templateEndDate', () => {
  it('conserva la duración del original', () => {
    expect(templateEndDate({ start_date: '2026-03-01', end_date_estimated: '2026-03-31' }, '2026-03-01', '2027-01-10')).toBe('2027-02-09')
  })

  it('queda vacía si terminaría antes del inicio o falta la fecha nueva', () => {
    const project = { start_date: null, end_date_estimated: '2026-02-01' }
    expect(templateEndDate(project, '2026-03-01', '2027-01-10')).toBeNull()
    expect(templateEndDate(project, '2026-01-01', '')).toBeNull()
  })
})

describe('buildTemplateTasks', () => {
  it('reinicia la tarea y recorre sus fechas', () => {
    expect(buildTemplateTasks([task()], options)).toEqual([{
      name: 'Instalar equipo',
      description: 'En sitio',
      status: 'pending',
      priority: 'high',
      responsible_partner_id: 'ana',
      start_date: '2027-01-11',
      due_date: '2027-01-14',
      estimated_hours: 6,
      estimated_cost: 1200,
      order_index: 20
    }])
  })

  it('omite las canceladas y conserva el orden', () => {
    const result = buildTemplateTasks([task({ name: 'A' }), task({ name: 'B', status: 'cancelled' }), task({ name: 'C' })], options)
    expect(result.map(t => t.name)).toEqual(['A', 'C'])
  })

  it('deja el responsable del proyecto si no se copian o la persona ya no está', () => {
    expect(buildTemplateTasks([task()], { ...options, keepResponsibles: false })[0]?.responsible_partner_id).toBeNull()
    expect(buildTemplateTasks([task({ responsible_partner_id: 'luis' })], options)[0]?.responsible_partner_id).toBeNull()
  })

  it('sin fecha de inicio nueva, las tareas quedan sin fechas', () => {
    const [result] = buildTemplateTasks([task()], { ...options, newStartDate: '' })
    expect(result?.start_date).toBeNull()
    expect(result?.due_date).toBeNull()
  })
})
