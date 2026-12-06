import { describe, expect, it } from 'vitest'
import type { ValleMissionRow } from '../../types/valle.types'
import {
  canCompleteMission,
  createEmptyMissionForm,
  createEmptyValleTaskForm,
  isMissionForPartner,
  isMissionOverdue,
  missionActions,
  missionDueLabel,
  missionSubtitle,
  missionToForm,
  sortMissions,
  toMissionDifficulty,
  toMissionStatus,
  toValleMission,
  validateMissionForm,
  validateTaskForm
} from '../../app/utils/valle/missions'
import { buildLocationSummary, emptyWorldData } from '../../app/utils/valle/summary'
import type { ValleAgendaItem } from '../../app/utils/valle/summary'
import { AGENDA_ACTIONS } from '../../app/utils/valle/summary'

const TODAY = '2026-11-28'
const ME = 'partner-me'

const mission = (overrides: Partial<ValleMissionRow> = {}): ValleMissionRow => ({
  id: 'm1',
  company_id: 'c1',
  title: 'Inventario físico',
  description: null,
  assignee_partner_id: ME,
  due_date: null,
  difficulty: 'normal',
  status: 'open',
  completed_at: null,
  completed_by: null,
  active: true,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  created_by: null,
  updated_by: null,
  ...overrides
})

describe('misiones: reglas', () => {
  it('está atrasada solo si sigue abierta y venció antes de hoy', () => {
    expect(isMissionOverdue(mission({ due_date: '2026-11-27' }), TODAY)).toBe(true)
    expect(isMissionOverdue(mission({ due_date: TODAY }), TODAY)).toBe(false)
    expect(isMissionOverdue(mission({ due_date: null }), TODAY)).toBe(false)
    expect(isMissionOverdue(mission({ due_date: '2026-11-01', status: 'done' }), TODAY)).toBe(false)
  })

  it('una misión es para mí si me la asignaron o está abierta al equipo', () => {
    expect(isMissionForPartner(mission(), ME)).toBe(true)
    expect(isMissionForPartner(mission({ assignee_partner_id: null }), ME)).toBe(true)
    expect(isMissionForPartner(mission({ assignee_partner_id: null }), null)).toBe(true)
    expect(isMissionForPartner(mission({ assignee_partner_id: 'otro' }), ME)).toBe(false)
  })

  it('la cumple su responsable, cualquiera si no tiene, o un admin', () => {
    expect(canCompleteMission(mission(), ME, false)).toBe(true)
    expect(canCompleteMission(mission({ assignee_partner_id: 'otro' }), ME, false)).toBe(false)
    expect(canCompleteMission(mission({ assignee_partner_id: 'otro' }), ME, true)).toBe(true)
    expect(canCompleteMission(mission({ assignee_partner_id: null }), ME, false)).toBe(true)
    expect(canCompleteMission(mission({ status: 'done' }), ME, true)).toBe(false)
  })

  it('ofrece editar y cancelar solo a admins', () => {
    expect(missionActions(mission(), ME, false).map(a => a.key)).toEqual(['complete-mission'])
    expect(missionActions(mission({ assignee_partner_id: 'otro' }), ME, false)).toEqual([])
    expect(missionActions(mission({ assignee_partner_id: 'otro' }), ME, true).map(a => a.key))
      .toEqual(['complete-mission', 'edit-mission', 'cancel-mission'])
    expect(missionActions(mission({ status: 'cancelled' }), ME, true)).toEqual([])
  })

  it('ordena atrasadas primero, luego por fecha y sin fecha al final', () => {
    const sorted = sortMissions([
      mission({ id: 'sin-fecha', due_date: null }),
      mission({ id: 'futura', due_date: '2026-12-10' }),
      mission({ id: 'atrasada', due_date: '2026-11-10' }),
      mission({ id: 'proxima', due_date: '2026-11-30' })
    ], TODAY)
    expect(sorted.map(m => m.id)).toEqual(['atrasada', 'proxima', 'futura', 'sin-fecha'])
  })

  it('describe responsable, dificultad y vencimiento', () => {
    expect(missionDueLabel(mission(), TODAY)).toBe('Sin fecha')
    expect(missionDueLabel(mission({ due_date: '2026-12-05' }), TODAY)).toMatch(/^Vence 5 dic/)
    expect(missionDueLabel(mission({ due_date: '2026-11-20' }), TODAY)).toMatch(/^Venció 20 nov/)
    expect(missionSubtitle(mission({ difficulty: 'hard' }), 'Ana López', TODAY)).toBe('Ana López · Difícil · Sin fecha')
    expect(missionSubtitle(mission({ assignee_partner_id: null }), null, TODAY)).toContain('Abierta al equipo')
    expect(missionSubtitle(mission(), null, TODAY)).toContain('Responsable asignado')
  })
})

describe('misiones: formularios', () => {
  it('valida título, largo y fecha', () => {
    const form = createEmptyMissionForm()
    expect(validateMissionForm(form)).toContain('título')
    expect(validateMissionForm({ ...form, title: '   ' })).toContain('título')
    expect(validateMissionForm({ ...form, title: 'x'.repeat(121) })).toContain('120')
    expect(validateMissionForm({ ...form, title: 'Ok', description: 'x'.repeat(1001) })).toContain('1000')
    expect(validateMissionForm({ ...form, title: 'Ok', dueDate: '05/12/2026' })).toContain('fecha')
    expect(validateMissionForm({ ...form, title: 'Ok', dueDate: '2026-12-05' })).toBeNull()
  })

  it('convierte una misión en formulario', () => {
    expect(missionToForm(mission({ description: 'Contar', due_date: '2026-12-05', difficulty: 'easy', assignee_partner_id: null })))
      .toEqual({ title: 'Inventario físico', description: 'Contar', assigneePartnerId: '', dueDate: '2026-12-05', difficulty: 'easy' })
  })

  it('una tarea exige proyecto y nombre', () => {
    const form = createEmptyValleTaskForm()
    expect(validateTaskForm(form)).toContain('proyecto')
    expect(validateTaskForm({ ...form, projectId: 'p1' })).toContain('nombre')
    expect(validateTaskForm({ ...form, projectId: 'p1', name: 'Cotizar' })).toBeNull()
  })
})

const agendaItem = (kind: ValleAgendaItem['kind'], id: string, overdue = false): ValleAgendaItem => ({
  id, kind, title: `${kind} ${id}`, subtitle: 's', route: '/admin', overdue, targetId: `t-${id}`, actions: AGENDA_ACTIONS[kind]
})

describe('pendientes propios en los lugares', () => {
  const data = {
    ...emptyWorldData(),
    agenda: [agendaItem('mission', '1', true), agendaItem('task', '2'), agendaItem('approval', '3'), agendaItem('activity', '4')],
    teamMissions: [{ id: 'mission-9', title: 'Ordenar vitrina', subtitle: 'Abierta al equipo', route: '/valle-bit?lugar=tablon' }]
  }

  it('el Tablón lista lo propio con sus acciones y aparte las misiones del equipo', () => {
    const summary = buildLocationSummary('tablon', data)
    expect(summary.items.map(i => i.kind)).toEqual(['mission', 'task', 'approval', 'activity'])
    expect(summary.items[0]).toMatchObject({ targetId: 't-1', flag: 'Atrasada' })
    expect(summary.items[2]?.actions?.map(a => a.key)).toEqual(['approve', 'reject'])
    expect(summary.stats.find(s => s.label === 'Misiones')?.value).toBe('1')
    expect(summary.sections?.[0]).toMatchObject({ title: 'Misiones del equipo' })
    expect(summary.sections?.[0]?.items).toHaveLength(1)
  })

  it('sin pendientes propios sigue mostrando las misiones del equipo', () => {
    const summary = buildLocationSummary('tablon', { ...data, agenda: [] })
    expect(summary.liveLine).toContain('Todo al día')
    expect(summary.sections?.[0]?.items).toHaveLength(1)
  })

  it('sin la migración de misiones no hay sección del equipo', () => {
    expect(buildLocationSummary('tablon', { ...data, teamMissions: null }).sections).toEqual([])
  })

  it('las acciones de cada tipo son las esperadas', () => {
    expect(AGENDA_ACTIONS.task.map(a => a.key)).toEqual(['complete-task'])
    expect(AGENDA_ACTIONS.activity.map(a => a.key)).toEqual(['done-activity'])
    expect(AGENDA_ACTIONS.mission.map(a => a.key)).toEqual(['complete-mission'])
  })
})

describe('toValleMission', () => {
  it('conserva la fila y estrecha dificultad y estado válidos', () => {
    const row = { ...mission(), difficulty: 'hard', status: 'done' }
    expect(toValleMission(row)).toEqual({ ...row, difficulty: 'hard', status: 'done' })
  })

  it('usa los defaults de la columna ante valores desconocidos', () => {
    const row = { ...mission(), difficulty: 'legendaria', status: 'archivada' }
    const result = toValleMission(row)
    expect(result.difficulty).toBe('normal')
    expect(result.status).toBe('open')
  })

  it('normaliza dificultad y estado por separado', () => {
    expect(toMissionDifficulty('easy')).toBe('easy')
    expect(toMissionDifficulty(null)).toBe('normal')
    expect(toMissionStatus('cancelled')).toBe('cancelled')
    expect(toMissionStatus(undefined)).toBe('open')
  })
})
