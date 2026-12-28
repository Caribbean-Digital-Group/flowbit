/**
 * Crear un proyecto a partir de otro (`/admin/projects/create?from=<id>`).
 *
 * Funciones puras: reciben el proyecto de origen y sus tareas, y devuelven lo que
 * se precarga en el formulario y las tareas que se crean al guardar. Todas las
 * fechas se recorren los mismos días naturales que separan el inicio original del
 * nuevo. No se copia nada de la ejecución: avance, horas y costos reales, notas,
 * estado, código ni el enlace público.
 */
import type { Database } from '~/types/database.types'
import { addDays } from './payroll'

type ProjectPriority = Database['public']['Enums']['project_priority']
type ProjectTaskStatus = Database['public']['Enums']['project_task_status']

export interface TemplateSourceProject {
  start_date: string | null
  end_date_estimated: string | null
}

export interface TemplateSourceTask {
  name: string | null
  description: string | null
  status: ProjectTaskStatus | null
  priority: ProjectPriority | null
  responsible_partner_id: string | null
  start_date: string | null
  due_date: string | null
  estimated_hours: number | null
  estimated_cost: number | null
  order_index: number | null
}

export interface TemplateTask {
  name: string
  description: string | null
  status: 'pending'
  priority: ProjectPriority
  /** `null` = la base asigna el responsable del proyecto. */
  responsible_partner_id: string | null
  start_date: string | null
  due_date: string | null
  estimated_hours: number
  estimated_cost: number
  order_index: number
}

export interface TemplateTaskOptions {
  /** Inicio del proyecto original (`templateAnchorDate`). */
  anchorDate: string | null
  newStartDate: string | null
  keepResponsibles: boolean
  /** Contactos que hoy se pueden asignar; los demás pasan al responsable del proyecto. */
  availablePartnerIds: ReadonlySet<string>
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Número de día natural. Usa UTC para que el horario de verano no altere la resta. */
const toDayNumber = (key: string | null | undefined): number | null => {
  const match = DATE_KEY.exec(key ?? '')
  if (!match) return null
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000
}

/** Las tareas canceladas no forman parte del plan que se reutiliza. */
export const reusableTasks = <T extends Pick<TemplateSourceTask, 'status'>>(tasks: readonly T[]): T[] =>
  tasks.filter(task => task.status !== 'cancelled')

/**
 * Día que equivale al inicio del proyecto original. Si el proyecto no tiene fecha
 * de inicio, es la fecha más temprana de sus tareas; sin fechas, `null`.
 */
export const templateAnchorDate = (
  project: TemplateSourceProject,
  tasks: readonly TemplateSourceTask[]
): string | null => {
  if (toDayNumber(project.start_date) !== null) return project.start_date
  const dates = reusableTasks(tasks)
    .flatMap(task => [task.start_date, task.due_date])
    .filter((date): date is string => toDayNumber(date) !== null)
    .sort()
  return dates[0] ?? null
}

/** Recorre una fecha del original; `null` si no hay con qué calcularla. */
export const shiftTemplateDate = (
  date: string | null,
  anchorDate: string | null,
  newStartDate: string | null
): string | null => {
  const anchor = toDayNumber(anchorDate)
  const start = toDayNumber(newStartDate)
  if (!date || toDayNumber(date) === null || anchor === null || start === null) return null
  return addDays(date, start - anchor)
}

/** Fin estimado del proyecto nuevo. Nunca antes de su inicio: la base lo rechaza. */
export const templateEndDate = (
  project: TemplateSourceProject,
  anchorDate: string | null,
  newStartDate: string | null
): string | null => {
  const end = shiftTemplateDate(project.end_date_estimated, anchorDate, newStartDate)
  return end && newStartDate && end >= newStartDate ? end : null
}

/** Tareas del proyecto nuevo: sin iniciar, con las fechas recorridas y en el mismo orden. */
export const buildTemplateTasks = (
  tasks: readonly TemplateSourceTask[],
  options: TemplateTaskOptions
): TemplateTask[] =>
  reusableTasks(tasks).map((task) => {
    const responsible = task.responsible_partner_id
    const keepResponsible = options.keepResponsibles
      && responsible !== null
      && options.availablePartnerIds.has(responsible)
    return {
      name: task.name?.trim() || 'Tarea sin nombre',
      description: task.description,
      status: 'pending',
      priority: task.priority ?? 'medium',
      responsible_partner_id: keepResponsible ? responsible : null,
      start_date: shiftTemplateDate(task.start_date, options.anchorDate, options.newStartDate),
      due_date: shiftTemplateDate(task.due_date, options.anchorDate, options.newStartDate),
      estimated_hours: task.estimated_hours ?? 0,
      estimated_cost: task.estimated_cost ?? 0,
      order_index: task.order_index ?? 10
    }
  })
