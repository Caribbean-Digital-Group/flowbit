import type { LocationItem, ValleAgendaItem, ValleDepartment, VallePayrollPeriod, ValleWorldData } from '~/utils/valle/summary'
import { AGENDA_ACTIONS, emptyWorldData } from '~/utils/valle/summary'
import type { ValleMissionRow } from '~/types/valle.types'
import type { CompanyMember } from '~/composables/useMembership'
import { isMissionOverdue, missionActions, missionSubtitle, sortMissions } from '~/utils/valle/missions'
import type { LocationId } from '~/utils/valle/types'
import { presetRange, previousRange } from '~/utils/dashboard'
import { expenseTotal } from '~/utils/expenses'
import { PAYROLL_STATUS_LABELS } from '~/utils/payroll'
import { localDateKey } from '~/utils/dates'

const browserTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/**
 * Datos del mundo de Valle Bit para la empresa en uso.
 *
 * No hay consultas propias: reutiliza los composables del panel, así que cada
 * persona ve exactamente lo que su rol ya le permite ver en `/admin` (mismo RLS).
 * Los marcadores se cargan al entrar; Gremio, Tesorería y Tablón, al visitarlos.
 */
export const useValleWorld = () => {
  const authStore = useAuthStore()
  const { getSalesKpis } = useSalesReport()
  const { getSnapshot } = useDashboard()
  const { getPaidInRange } = useExpense()
  const { getSuggestions } = useRestock()
  const { getAll: getEmployees } = useEmployee()
  const { getPeriods } = usePayroll()
  const { getAssignedTasksForPartner } = useProjectTask()
  const { getOpenActivities } = useApprovalActivity()
  const { getActivitiesByCompany } = useCrmActivity()
  const { getOpenByCompany: getOpenMissions, isUnavailable: missionsUnavailable } = useValleMission()
  const { getCompanyMembers } = useMembership()

  const data = ref<ValleWorldData>(emptyWorldData())
  const isLoading = ref(false)
  /** Equipo de la empresa: nombres de responsables y opciones para asignar. */
  const members = ref<CompanyMember[]>([])
  /** Misiones abiertas tal como vienen de la base, para editarlas. */
  const openMissions = ref<ValleMissionRow[]>([])
  let requestId = 0

  const sumExpenses = (rows: { amount: number; tax_amount: number }[]): number =>
    rows.reduce((sum, row) => sum + expenseTotal(row.amount, row.tax_amount), 0)

  /** Marcadores y datos generales del mes en curso. */
  const load = async (companyId: string | null): Promise<void> => {
    const current = ++requestId
    const currency = (authStore.selectedCompany?.currency ?? 'MXN').toUpperCase()
    data.value = emptyWorldData(currency)
    members.value = []
    openMissions.value = []
    if (!companyId) return

    isLoading.value = true
    const range = presetRange('this_month')
    const previous = previousRange('this_month', range)

    try {
      const [kpis, previousKpis, expenses, previousExpenses, snapshotResult, restock] = await Promise.all([
        getSalesKpis(companyId, range.from, range.to),
        getSalesKpis(companyId, previous.from, previous.to),
        getPaidInRange(companyId, range.from, range.to),
        getPaidInRange(companyId, previous.from, previous.to),
        getSnapshot(companyId, { range, comparison: previous, today: localDateKey(), timeZone: browserTimeZone() }),
        getSuggestions(companyId)
      ])
      if (current !== requestId) return

      data.value = {
        ...data.value,
        currency: (kpis?.totals.currency ?? snapshotResult.snapshot?.company_currency ?? currency).toUpperCase(),
        kpis,
        previousKpis,
        expensesPaid: sumExpenses(expenses),
        previousExpensesPaid: sumExpenses(previousExpenses),
        snapshot: snapshotResult.snapshot,
        lowStock: restock.length
      }
    } catch (error) {
      console.error('Error loading Valle Bit world:', error)
    } finally {
      if (current === requestId) isLoading.value = false
    }
  }

  const loadDepartments = async (companyId: string): Promise<ValleDepartment[]> => {
    const employees = await getEmployees(companyId)
    const groups = new Map<string, string[]>()
    for (const employee of employees) {
      if (employee.active === false) continue
      const department = employee.department_name ?? 'Sin departamento'
      const members = groups.get(department) ?? []
      members.push(employee.partner_name ?? 'Sin nombre')
      groups.set(department, members)
    }
    return [...groups.entries()]
      .map(([name, members]) => ({ name, members: members.sort((a, b) => a.localeCompare(b, 'es')) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }

  const loadPayroll = async (companyId: string): Promise<VallePayrollPeriod[]> => {
    const periods = await getPeriods(companyId)
    return [...periods]
      .sort((a, b) => b.start_date.localeCompare(a.start_date))
      .slice(0, 12)
      .map(period => ({
        id: period.id,
        name: period.name,
        statusLabel: PAYROLL_STATUS_LABELS[period.status] ?? period.status,
        totalNet: Number(period.total_net) || 0
      }))
  }

  const memberName = (partnerId: string | null): string | null => {
    if (!partnerId) return null
    const member = members.value.find(entry => entry.partner_id === partnerId)
    return member ? (member.partner_display_name || member.partner_name) : null
  }

  /**
   * Pendientes propios, como en la campana del panel: tareas donde soy responsable,
   * avisos de aprobación, seguimientos de CRM a mi cargo y misiones asignadas a mí.
   * Las misiones del resto del equipo y las abiertas a todos van aparte.
   */
  const loadPending = async (companyId: string): Promise<Pick<ValleWorldData, 'agenda' | 'teamMissions'>> => {
    const partnerId = authStore.partner?.id ?? null
    if (!partnerId) return { agenda: [], teamMissions: [] }
    const isAdmin = authStore.isSelectedCompanyAdmin
    const today = localDateKey()

    const [tasks, approvals, activities, missions, team] = await Promise.all([
      getAssignedTasksForPartner(partnerId, companyId),
      getOpenActivities(companyId, partnerId),
      getActivitiesByCompany(companyId),
      getOpenMissions(companyId),
      members.value.length ? Promise.resolve(members.value) : getCompanyMembers(companyId)
    ])
    members.value = team
    openMissions.value = missions

    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    const dateMs = (value: string | null | undefined): number => {
      const ms = value ? new Date(value).getTime() : Number.NaN
      return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms
    }
    const items: (ValleAgendaItem & { at: number })[] = []

    for (const mission of missions) {
      if (mission.assignee_partner_id !== partnerId) continue
      items.push({
        id: mission.id,
        kind: 'mission',
        title: mission.title,
        subtitle: missionSubtitle(mission, 'Para ti', today),
        route: '/valle-bit?lugar=tablon',
        overdue: isMissionOverdue(mission, today),
        targetId: mission.id,
        actions: missionActions(mission, partnerId, isAdmin),
        at: dateMs(mission.due_date ? `${mission.due_date}T00:00:00` : null)
      })
    }
    for (const task of tasks) {
      if (!task.id || task.status === 'completed' || task.status === 'cancelled') continue
      items.push({
        id: task.id,
        kind: 'task',
        title: task.name ?? 'Tarea sin título',
        subtitle: task.project_name ?? 'Proyecto',
        route: `/admin/tasks/${task.id}`,
        overdue: Boolean(task.is_overdue),
        highPriority: task.priority === 'high' || task.priority === 'urgent',
        targetId: task.id,
        actions: AGENDA_ACTIONS.task,
        at: dateMs(task.due_date ?? task.created_at)
      })
    }
    for (const activity of approvals) {
      const at = dateMs(activity.scheduled_at)
      items.push({
        id: activity.id,
        kind: 'approval',
        title: activity.title,
        subtitle: activity.actionable ? 'Aprobación por decidir' : 'Aviso de aprobación',
        route: `/admin/approval-requests/${activity.request_id}`,
        overdue: activity.actionable && at < startOfToday.getTime(),
        targetId: activity.request_id,
        // Los avisos informativos (devuelta, mención…) no se deciden: solo se abren.
        actions: activity.actionable ? AGENDA_ACTIONS.approval : [],
        at
      })
    }
    for (const activity of activities) {
      if (!activity.id || !activity.lead_id || activity.status === 'done') continue
      if (activity.responsible_partner_id !== partnerId) continue
      items.push({
        id: activity.id,
        kind: 'activity',
        title: activity.title ?? 'Actividad CRM',
        subtitle: activity.lead_name ?? 'Lead',
        route: `/admin/crm/leads/${activity.lead_id}`,
        overdue: activity.status === 'overdue',
        targetId: activity.id,
        actions: AGENDA_ACTIONS.activity,
        at: dateMs(activity.scheduled_at ?? activity.created_at)
      })
    }

    const teamMissions: LocationItem[] = sortMissions(
      missions.filter(mission => mission.assignee_partner_id !== partnerId),
      today
    ).map(mission => ({
      id: `mission-${mission.id}`,
      title: mission.title,
      subtitle: missionSubtitle(mission, memberName(mission.assignee_partner_id), today),
      route: '/valle-bit?lugar=tablon',
      flag: isMissionOverdue(mission, today) ? 'Atrasada' : undefined,
      kind: 'mission' as const,
      targetId: mission.id,
      actions: missionActions(mission, partnerId, isAdmin)
    }))

    return {
      agenda: items.sort((a, b) => a.at - b.at).map(({ at: _at, ...item }) => item),
      // Sin la migración de misiones no se muestra la sección del equipo.
      teamMissions: missionsUnavailable.value ? null : teamMissions
    }
  }

  /** Lugares que muestran pendientes propios. */
  const PENDING_LOCATIONS: LocationId[] = ['tablon', 'taller', 'ayuntamiento', 'oficina']

  /** Carga, una vez por empresa, lo que solo se necesita dentro de un edificio. */
  const loadLocation = async (id: LocationId, companyId: string | null): Promise<void> => {
    if (!companyId) return
    const current = requestId
    try {
      if (id === 'gremio' && data.value.departments === null) {
        const departments = await loadDepartments(companyId)
        if (current === requestId) data.value = { ...data.value, departments }
      }
      if (id === 'tesoreria' && data.value.payrollPeriods === null) {
        const payrollPeriods = await loadPayroll(companyId)
        if (current === requestId) data.value = { ...data.value, payrollPeriods }
      }
      if (PENDING_LOCATIONS.includes(id) && data.value.agenda === null) {
        const pending = await loadPending(companyId)
        if (current === requestId) data.value = { ...data.value, ...pending }
      }
    } catch (error) {
      console.error('Error loading Valle Bit location:', error)
    }
  }

  /**
   * Tras una acción rápida: vuelve a leer los pendientes y la foto del tablero,
   * de donde salen los contadores de «Pendientes» y de cada lugar.
   */
  const refreshAfterAction = async (companyId: string | null): Promise<void> => {
    if (!companyId) return
    const current = requestId
    const range = presetRange('this_month')
    try {
      const [pending, snapshotResult] = await Promise.all([
        loadPending(companyId),
        getSnapshot(companyId, {
          range,
          comparison: previousRange('this_month', range),
          today: localDateKey(),
          timeZone: browserTimeZone()
        })
      ])
      if (current !== requestId) return
      data.value = { ...data.value, ...pending, snapshot: snapshotResult.snapshot ?? data.value.snapshot }
    } catch (error) {
      console.error('Error refreshing Valle Bit pending items:', error)
    }
  }

  /** Asegura la lista del equipo (para los formularios de asignación). */
  const ensureMembers = async (companyId: string | null): Promise<void> => {
    if (!companyId || members.value.length) return
    const current = requestId
    const team = await getCompanyMembers(companyId)
    if (current === requestId) members.value = team
  }

  return { data, isLoading, members, openMissions, load, loadLocation, refreshAfterAction, ensureMembers }
}
