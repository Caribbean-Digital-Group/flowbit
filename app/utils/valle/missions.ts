// Misiones de Valle Bit: reglas de presentación y validación del formulario.
// Las reglas de permiso reales viven en la base (RPC `valle_*_mission`); aquí
// solo se decide qué botones mostrar. Funciones puras, probadas en
// `tests/utils/valleMissions.test.ts`.
import type { Tables } from '~/types/database.types'
import type { ValleMissionDifficulty, ValleMissionRow, ValleMissionStatus } from '~/types/valle.types'
import type { ItemAction } from './summary'

export interface MissionDifficultyOption {
  value: ValleMissionDifficulty
  label: string
  emoji: string
}

export const MISSION_DIFFICULTIES: MissionDifficultyOption[] = [
  { value: 'easy', label: 'Sencilla', emoji: '🟢' },
  { value: 'normal', label: 'Normal', emoji: '🟡' },
  { value: 'hard', label: 'Difícil', emoji: '🔴' }
]

export const missionDifficultyLabel = (difficulty: ValleMissionDifficulty): string =>
  MISSION_DIFFICULTIES.find(option => option.value === difficulty)?.label ?? 'Normal'

const DIFFICULTIES: readonly ValleMissionDifficulty[] = ['easy', 'normal', 'hard']
const STATUSES: readonly ValleMissionStatus[] = ['open', 'done', 'cancelled']

/** Dificultad leída de la base (`text`). Un valor desconocido cuenta como `normal`, el default de la columna. */
export const toMissionDifficulty = (value: string | null | undefined): ValleMissionDifficulty =>
  DIFFICULTIES.find(option => option === value) ?? 'normal'

/** Estado leído de la base (`text`). Un valor desconocido cuenta como `open`, el default de la columna. */
export const toMissionStatus = (value: string | null | undefined): ValleMissionStatus =>
  STATUSES.find(option => option === value) ?? 'open'

/** Fila de `valle_mission` (tabla o RPC) con dificultad y estado estrechados. */
export const toValleMission = (row: Tables<'valle_mission'>): ValleMissionRow => ({
  ...row,
  difficulty: toMissionDifficulty(row.difficulty),
  status: toMissionStatus(row.status)
})

export const MISSION_TITLE_MAX = 120
export const MISSION_DESCRIPTION_MAX = 1000

export interface MissionFormData {
  title: string
  description: string
  /** Cadena vacía = sin responsable (abierta al equipo). */
  assigneePartnerId: string
  /** `YYYY-MM-DD` o cadena vacía. */
  dueDate: string
  difficulty: ValleMissionDifficulty
}

export const createEmptyMissionForm = (): MissionFormData => ({
  title: '',
  description: '',
  assigneePartnerId: '',
  dueDate: '',
  difficulty: 'normal'
})

export const missionToForm = (mission: ValleMissionRow): MissionFormData => ({
  title: mission.title,
  description: mission.description ?? '',
  assigneePartnerId: mission.assignee_partner_id ?? '',
  dueDate: mission.due_date ?? '',
  difficulty: mission.difficulty
})

/** Primer problema del formulario, o `null` si se puede enviar. */
export const validateMissionForm = (form: MissionFormData): string | null => {
  const title = form.title.trim()
  if (!title) return 'Escribe un título para la misión.'
  if (title.length > MISSION_TITLE_MAX) return `El título admite hasta ${MISSION_TITLE_MAX} caracteres.`
  if (form.description.length > MISSION_DESCRIPTION_MAX) return `La descripción admite hasta ${MISSION_DESCRIPTION_MAX} caracteres.`
  if (form.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)) return 'La fecha límite no es válida.'
  return null
}

/** Atrasada: abierta y con fecha límite anterior a hoy (`YYYY-MM-DD` local). */
export const isMissionOverdue = (mission: Pick<ValleMissionRow, 'status' | 'due_date'>, today: string): boolean =>
  mission.status === 'open' && !!mission.due_date && mission.due_date < today

/** Es «mía»: asignada a mí o abierta al equipo. */
export const isMissionForPartner = (mission: Pick<ValleMissionRow, 'assignee_partner_id'>, partnerId: string | null): boolean =>
  mission.assignee_partner_id === null || (!!partnerId && mission.assignee_partner_id === partnerId)

/** Espejo de la regla de `valle_set_mission_status` para decidir si se muestra «Cumplir». */
export const canCompleteMission = (
  mission: Pick<ValleMissionRow, 'status' | 'assignee_partner_id'>,
  partnerId: string | null,
  isAdmin: boolean
): boolean => mission.status === 'open' && (isAdmin || isMissionForPartner(mission, partnerId))

/** Atrasadas primero, luego por fecha límite (sin fecha al final) y por antigüedad. */
export const sortMissions = <T extends Pick<ValleMissionRow, 'status' | 'due_date' | 'created_at'>>(missions: T[], today: string): T[] =>
  [...missions].sort((a, b) => {
    const overdue = Number(isMissionOverdue(b, today)) - Number(isMissionOverdue(a, today))
    if (overdue !== 0) return overdue
    if (a.due_date !== b.due_date) {
      if (!a.due_date) return 1
      if (!b.due_date) return -1
      return a.due_date.localeCompare(b.due_date)
    }
    return a.created_at.localeCompare(b.created_at)
  })

/** «Vence 5 dic», «Venció 20 nov» o «Sin fecha». */
export const missionDueLabel = (mission: Pick<ValleMissionRow, 'status' | 'due_date'>, today: string): string => {
  if (!mission.due_date) return 'Sin fecha'
  const [year, month, day] = mission.due_date.split('-').map(Number)
  const label = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })
    .format(new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1))
  return `${isMissionOverdue(mission, today) ? 'Venció' : 'Vence'} ${label}`
}

/** Botones de una misión abierta según quién la mira. */
export const missionActions = (
  mission: Pick<ValleMissionRow, 'status' | 'assignee_partner_id'>,
  partnerId: string | null,
  isAdmin: boolean
): ItemAction[] => {
  if (mission.status !== 'open') return []
  const actions: ItemAction[] = []
  if (canCompleteMission(mission, partnerId, isAdmin)) actions.push({ key: 'complete-mission', label: 'Cumplir', tone: 'primary' })
  if (isAdmin) {
    actions.push({ key: 'edit-mission', label: 'Editar', tone: 'neutral' })
    actions.push({ key: 'cancel-mission', label: 'Cancelar', tone: 'danger' })
  }
  return actions
}

/** «Ana López · Difícil · Vence 5 dic». */
export const missionSubtitle = (
  mission: Pick<ValleMissionRow, 'status' | 'due_date' | 'difficulty' | 'assignee_partner_id'>,
  assigneeName: string | null,
  today: string
): string => [
  mission.assignee_partner_id ? (assigneeName ?? 'Responsable asignado') : 'Abierta al equipo',
  missionDifficultyLabel(mission.difficulty),
  missionDueLabel(mission, today)
].join(' · ')

/** Alta rápida de una tarea de proyecto desde el Taller. */
export interface ValleTaskFormData {
  projectId: string
  name: string
  /** Cadena vacía = sin responsable. */
  responsiblePartnerId: string
  /** `YYYY-MM-DD` o cadena vacía. */
  dueDate: string
  priority: 'low' | 'medium' | 'high' | 'urgent'
}

export const createEmptyValleTaskForm = (): ValleTaskFormData => ({
  projectId: '',
  name: '',
  responsiblePartnerId: '',
  dueDate: '',
  priority: 'medium'
})

export const validateTaskForm = (form: ValleTaskFormData): string | null => {
  if (!form.projectId) return 'Elige el proyecto de la tarea.'
  if (!form.name.trim()) return 'Escribe el nombre de la tarea.'
  if (form.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)) return 'La fecha límite no es válida.'
  return null
}
