<script setup lang="ts">
// Vista privada: no debe aparecer en buscadores aunque alguien enlace la URL
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })

import { storeToRefs } from 'pinia'
import type { Database } from '~/types/database.types'
import type { PendingInvitation } from '~/composables/useMembership'
import type { QuoteExpiringNotice, QuoteResponseNotice } from '~/composables/useOrderQuote'
import { quoteDaysLeft, quoteExpiryLabel } from '~/utils/quote'
import type { ApprovalActivityRow } from '~/types/approval.types'
import { APPROVAL_ACTIVITY_LABELS } from '~/utils/approvals'
import type { ValleMissionRow } from '~/types/valle.types'
import { isMissionOverdue, missionDifficultyLabel, missionDueLabel } from '~/utils/valle/missions'
import type { ExpenseBudgetAlert } from '~/utils/expenses'

type TaskViewRow = Database['public']['Views']['v_project_tasks']['Row']
type CrmActivityViewRow = Database['public']['Views']['v_crm_activities']['Row']
type PartnerCompanyRole = Database['public']['Enums']['partner_company_role']

// Estado del sidebar
const isSidebarCollapsed = ref(false)
const isMobileMenuOpen = ref(false)

// Toggle sidebar en desktop (colapsado/expandido)
const toggleSidebarCollapse = () => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value
}

// Toggle sidebar en mobile
const toggleMobileMenu = () => {
  isMobileMenuOpen.value = !isMobileMenuOpen.value
}

// Paleta de comandos (Ctrl+K / ⌘K): ver components/CommandPalette.vue
const isCommandPaletteOpen = ref(false)
const commandShortcutLabel = ref('Ctrl K')
onMounted(() => {
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
    commandShortcutLabel.value = '⌘K'
  }
})

// Asistente Bit (TRY-134): su componente trae todo el manual (~270 KB), así que no viaja
// en el bloque del layout. Se monta cuando el navegador queda libre, después del primer pintado.
const isAssistantReady = ref(false)
onMounted(() => {
  const mountAssistant = () => { isAssistantReady.value = true }
  if ('requestIdleCallback' in window) window.requestIdleCallback(mountAssistant, { timeout: 3000 })
  else setTimeout(mountAssistant, 1500)
})

// Cerrar mobile menu al cambiar de ruta
const route = useRoute()
watch(() => route.path, () => {
  isMobileMenuOpen.value = false
})

// Función para determinar si un item del menú está activo
const isMenuItemActive = (item: { to: string; exact?: boolean }) => {
  if (item.exact) {
    return route.path === item.to
  }
  return route.path === item.to || route.path.startsWith(item.to + '/')
}

// Auth Store
const authStore = useAuthStore()
const { partner, selectedCompanyId: selectedCompanyIdRef, pendingInvitationCount } = storeToRefs(authStore)
const { getAssignedTasksForPartner } = useProjectTask()
const { getOpenActivities: getOpenApprovalActivities, markRead: markApprovalActivitiesRead } = useApprovalActivity()
const { getActivitiesByCompany } = useCrmActivity()
const { getMyInvitations, respondInvitation } = useMembership()
const { getUnseenQuoteResponses, getExpiringQuotes } = useOrderQuote()
// Misiones de Valle Bit asignadas a la persona (TRY-81)
const { getAssignedOpen: getAssignedMissions } = useValleMission()
// Presupuestos de gasto del mes que llegaron al 80 % o al 100 % (TRY-92)
const { getMonthStatus: getBudgetMonthStatus } = useExpenseBudget()
// Servicios: cargos en borrador por revisar y contratos por vencer (TRY-172)
const { getSummary: getServiceSummary } = useServiceContract()

const assignedTasksPreview = ref<TaskViewRow[]>([])
const pendingApprovalsPreview = ref<ApprovalActivityRow[]>([])
const crmActivitiesPreview = ref<CrmActivityViewRow[]>([])
const quoteResponsesPreview = ref<QuoteResponseNotice[]>([])
// Cotizaciones compartidas sin respuesta que vencen pronto (TRY-124)
const expiringQuotesPreview = ref<QuoteExpiringNotice[]>([])
const missionsPreview = ref<ValleMissionRow[]>([])
const budgetAlertsPreview = ref<ExpenseBudgetAlert[]>([])
const serviceSummary = ref<ServiceContractSummary>(emptyServiceContractSummary())
const serviceNoticeToday = localDateKey()
const isTaskNotifOpen = ref(false)
const isLoadingAssignedTasks = ref(false)
const taskNotifRef = ref<HTMLElement | null>(null)

const taskStatusLabels: Record<string, string> = {
  pending: 'Inicio',
  in_progress: 'En proceso',
  completed: 'Terminada',
  cancelled: 'Cancelada'
}

const activityTypeLabels: Record<string, string> = {
  call: 'Llamada',
  meeting: 'Reunión',
  email: 'Correo',
  demo: 'Demo',
  followup: 'Seguimiento',
  task: 'Tarea'
}

const visibleAssignedTasks = computed(() =>
  assignedTasksPreview.value.filter((t) => {
    const st = t.status ?? 'pending'
    return st !== 'completed' && st !== 'cancelled'
  })
)

const visibleCrmActivities = computed(() =>
  crmActivitiesPreview.value
    .filter((a) => (a.status ?? 'pending').toLowerCase() !== 'done')
    .sort((a, b) => {
      if (!a.scheduled_at && !b.scheduled_at) return 0
      if (!a.scheduled_at) return 1
      if (!b.scheduled_at) return -1
      return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
    })
)

const openAssignedTaskCount = computed(() => visibleAssignedTasks.value.length)
const pendingApprovalCount = computed(() => pendingApprovalsPreview.value.length)
const openCrmActivityCount = computed(() => visibleCrmActivities.value.length)

const taskNotifBadgeTotal = computed(
  () =>
    openAssignedTaskCount.value
    + pendingApprovalCount.value
    + openCrmActivityCount.value
    + quoteResponsesPreview.value.length
    + expiringQuotesPreview.value.length
    + missionsPreview.value.length
    + budgetAlertsPreview.value.length
    + serviceSummary.value.pendingCount
    + serviceSummary.value.expiringCount
)

const notificationBadgeLabel = computed(() => {
  const n = taskNotifBadgeTotal.value
  if (n > 99) return '99+'
  return String(n)
})

async function refreshTaskNotifPanel() {
  const companyId = selectedCompanyIdRef.value
  const partnerId = partner.value?.id
  if (!companyId || !partnerId) {
    assignedTasksPreview.value = []
    pendingApprovalsPreview.value = []
    crmActivitiesPreview.value = []
    quoteResponsesPreview.value = []
    expiringQuotesPreview.value = []
    missionsPreview.value = []
    budgetAlertsPreview.value = []
    serviceSummary.value = emptyServiceContractSummary()
    return
  }
  isLoadingAssignedTasks.value = true
  try {
    const now = new Date()
    const [tasks, approvals, activities, quoteResponses, expiringQuotes, missions, budgetStatus, services] = await Promise.all([
      getAssignedTasksForPartner(partnerId, companyId),
      getOpenApprovalActivities(companyId, partnerId, 30),
      getActivitiesByCompany(companyId),
      getUnseenQuoteResponses(companyId),
      getExpiringQuotes(companyId),
      getAssignedMissions(companyId, partnerId),
      // Solo owner/admin administra el presupuesto: a ellos va el aviso.
      authStore.isSelectedCompanyAdmin
        ? getBudgetMonthStatus(companyId, now.getFullYear(), now.getMonth() + 1)
        : Promise.resolve([]),
      // Owner/admin ven los de toda la empresa; un miembro, los de los servicios que vende.
      getServiceSummary(companyId, {
        salespersonPartnerId: authStore.isSelectedCompanyAdmin ? null : partnerId
      })
    ])
    serviceSummary.value = services
    missionsPreview.value = missions
    budgetAlertsPreview.value = buildBudgetAlerts(budgetStatus.map(row => ({
      categoryId: row.category_id,
      categoryName: row.category_name,
      budget: row.budget,
      spent: row.spent
    })))
    assignedTasksPreview.value = tasks
    quoteResponsesPreview.value = quoteResponses
    expiringQuotesPreview.value = expiringQuotes
    pendingApprovalsPreview.value = approvals
    crmActivitiesPreview.value = activities.filter((activity) => {
      if (!activity.responsible_partner_id) return false
      return activity.responsible_partner_id === partnerId
    })
  } finally {
    isLoadingAssignedTasks.value = false
  }
}

function toggleTaskNotif() {
  isTaskNotifOpen.value = !isTaskNotifOpen.value
  if (isTaskNotifOpen.value) {
    void refreshTaskNotifPanel()
  }
}

function closeTaskNotif() {
  isTaskNotifOpen.value = false
}

function formatTaskDueShort(d: string | null): string {
  if (!d) return ''
  try {
    // Append T00:00:00 so the date-only string is parsed as local midnight, not UTC midnight
    const parsed = d.includes('T') ? new Date(d) : new Date(d + 'T00:00:00')
    return new Intl.DateTimeFormat('es-MX', { month: 'short', day: 'numeric' }).format(parsed)
  } catch {
    return d
  }
}

function openTaskDetailFromNotif(task: TaskViewRow) {
  if (!task.id) return
  closeTaskNotif()
  navigateTo(`/admin/tasks/${task.id}`)
}

const approvalActivityLabel = (kind: string): string => APPROVAL_ACTIVITY_LABELS[kind] ?? 'Aviso'

const approvalActivityBadge = (activity: ApprovalActivityRow): string => {
  if (['rejected', 'expired', 'cancelled'].includes(activity.kind)) return 'bg-red-100 text-red-700'
  if (['approved', 'auto_approved'].includes(activity.kind)) return 'bg-emerald-100 text-emerald-700'
  if (activity.kind === 'reminder' || activity.kind === 'escalated') return 'bg-orange-100 text-orange-700'
  return activity.actionable ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
}

async function openApprovalDetailFromNotif(activity: ApprovalActivityRow) {
  closeTaskNotif()
  // Los avisos informativos se cierran al abrirse; los de acción, al decidir
  if (!activity.read_at) void markApprovalActivitiesRead([activity.id])
  await navigateTo(`/admin/approval-requests/${activity.request_id}`)
}

async function markAllApprovalNotificationsRead() {
  const companyId = selectedCompanyIdRef.value
  if (!companyId) return
  await markApprovalActivitiesRead(null, companyId)
  await refreshTaskNotifPanel()
}

function formatActivityScheduleShort(date: string | null): string {
  if (!date) return ''
  try {
    return new Intl.DateTimeFormat('es-MX', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(date))
  } catch {
    return date
  }
}

function openQuoteResponseFromNotif(notice: QuoteResponseNotice) {
  closeTaskNotif()
  navigateTo(`/admin/orders/${notice.id}`)
}

function openExpiringQuoteFromNotif(notice: QuoteExpiringNotice) {
  closeTaskNotif()
  navigateTo(`/admin/orders/${notice.id}`)
}

function openServiceNoticeFromNotif(path: string) {
  closeTaskNotif()
  navigateTo(path)
}

function openBudgetAlertFromNotif() {
  closeTaskNotif()
  navigateTo('/admin/expense-budgets')
}

function formatBudgetMoney(value: number): string {
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: selectedCompany.value?.currency || 'MXN',
      maximumFractionDigits: 0
    }).format(value)
  } catch {
    return value.toFixed(0)
  }
}

function openMissionFromNotif() {
  closeTaskNotif()
  navigateTo('/valle-bit?lugar=tablon')
}

function openCrmActivityFromNotif(activity: CrmActivityViewRow) {
  if (!activity.lead_id) return
  closeTaskNotif()
  navigateTo(`/admin/crm/leads/${activity.lead_id}`)
}

// ============================================================================
// Invitaciones recibidas (dropdown)
// ============================================================================
const invitationsPreview = ref<PendingInvitation[]>([])
const isInvitationsOpen = ref(false)
const isLoadingInvitations = ref(false)
const respondingInvitationId = ref<string | null>(null)
const invitationsRef = ref<HTMLElement | null>(null)

const invitationRoleLabels: Record<PartnerCompanyRole, string> = {
  owner: 'Owner',
  admin: 'Administrador',
  member: 'Miembro',
  viewer: 'Lector',
  guest: 'Invitado'
}

const invitationsBadgeLabel = computed(() => {
  const n = pendingInvitationCount.value
  if (n > 99) return '99+'
  return String(n)
})

async function refreshInvitationsPreview() {
  if (!partner.value) {
    invitationsPreview.value = []
    return
  }
  isLoadingInvitations.value = true
  try {
    invitationsPreview.value = await getMyInvitations()
    await authStore.fetchPendingInvitationCount()
  } finally {
    isLoadingInvitations.value = false
  }
}

function toggleInvitationsDropdown() {
  isInvitationsOpen.value = !isInvitationsOpen.value
  if (isInvitationsOpen.value) {
    void refreshInvitationsPreview()
  }
}

function closeInvitations() {
  isInvitationsOpen.value = false
}

async function respondInvitationFromHeader(relationshipId: string, accept: boolean) {
  respondingInvitationId.value = relationshipId
  try {
    const result = await respondInvitation(relationshipId, accept)
    if (!result.success) return
    invitationsPreview.value = invitationsPreview.value.filter(i => i.relationship_id !== relationshipId)
    await authStore.fetchPendingInvitationCount()
    if (accept) {
      await authStore.fetchCompanies()
    }
  } finally {
    respondingInvitationId.value = null
  }
}

watch([selectedCompanyIdRef, partner], () => {
  void refreshTaskNotifPanel()
}, { immediate: true })

watch(partner, (current) => {
  if (current) {
    void authStore.fetchPendingInvitationCount()
  }
}, { immediate: true })

const availableCompanies = computed(() =>
  authStore.companies.map(c => c.company)
)

const selectedCompanyId = computed(() => authStore.selectedCompanyId ?? '')
const isCompanySelectorOpen = ref(false)

const selectedCompany = computed(() => authStore.selectedCompany)

const selectCompany = (companyId: string) => {
  authStore.selectCompany(companyId)
  isCompanySelectorOpen.value = false
}

const toggleCompanySelector = () => {
  isCompanySelectorOpen.value = !isCompanySelectorOpen.value
}

onMounted(async () => {
  if (!authStore.isAuthenticated) {
    await authStore.loadSession()
  }
  if (!authStore.isAuthenticated) {
    await navigateTo('/')
  }
})

// Cerrar selector al hacer click fuera
const companySelectorRef = ref<HTMLElement | null>(null)
onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})
onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
})
const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as Node
  if (companySelectorRef.value && !companySelectorRef.value.contains(target)) {
    isCompanySelectorOpen.value = false
  }
  if (taskNotifRef.value && !taskNotifRef.value.contains(target)) {
    isTaskNotifOpen.value = false
  }
  if (invitationsRef.value && !invitationsRef.value.contains(target)) {
    isInvitationsOpen.value = false
  }
}

// Definición de módulos del sidebar
interface MenuItem {
  title: string
  to: string
  exact?: boolean
  iconPaths: string[]
}

interface MenuGroup {
  id: string
  title?: string
  accentColor?: string
  separator?: boolean
  items: MenuItem[]
}

const groupAccentClasses: Record<string, { bar: string; text: string; dot: string }> = {
  sky: { bar: 'bg-sky-500', text: 'text-sky-600', dot: 'bg-sky-400' },
  emerald: { bar: 'bg-emerald-500', text: 'text-emerald-600', dot: 'bg-emerald-400' },
  orange: { bar: 'bg-orange-500', text: 'text-orange-600', dot: 'bg-orange-400' },
  violet: { bar: 'bg-violet-500', text: 'text-violet-600', dot: 'bg-violet-400' },
  amber: { bar: 'bg-amber-500', text: 'text-amber-600', dot: 'bg-amber-400' },
  fuchsia: { bar: 'bg-fuchsia-500', text: 'text-fuchsia-600', dot: 'bg-fuchsia-400' },
  rose: { bar: 'bg-rose-500', text: 'text-rose-600', dot: 'bg-rose-400' },
}

const menuGroups: MenuGroup[] = [
  {
    id: 'general',
    items: [
      {
        title: 'Dashboard',
        to: '/admin',
        exact: true,
        iconPaths: [
          'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z'
        ]
      },
      {
        title: 'Agenda',
        to: '/admin/agenda',
        iconPaths: [
          'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
          'M10 15h4'
        ]
      },
      {
        title: 'Valle Bit',
        to: '/valle-bit',
        iconPaths: [
          'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7'
        ]
      },
      {
        title: 'Contactos',
        to: '/admin/partners',
        iconPaths: [
          'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z'
        ]
      },
    ]
  },
  {
    id: 'crm',
    title: 'CRM',
    accentColor: 'sky',
    items: [
      {
        title: 'Tablero',
        to: '/admin/crm/kanban',
        iconPaths: [
          'M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2'
        ]
      },
      {
        title: 'Leads',
        to: '/admin/crm/leads',
        iconPaths: [
          'M17 20h5v-2a4 4 0 00-3-3.87',
          'M9 20H4v-2a4 4 0 013-3.87m6-1a4 4 0 100-8 4 4 0 000 8zm6 3a3 3 0 11-6 0 3 3 0 016 0zM3 7l2 2 4-4'
        ]
      },
      {
        title: 'Pipeline',
        to: '/admin/crm/stages',
        iconPaths: [
          'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
        ]
      },
      {
        title: 'Motivos de pérdida',
        to: '/admin/crm/lost-reasons',
        iconPaths: [
          'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
    ]
  },
  {
    id: 'ventas',
    title: 'Ventas / Compras',
    accentColor: 'emerald',
    items: [
      {
        title: 'Órdenes',
        to: '/admin/orders',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01'
        ]
      },
      {
        title: 'Por surtir',
        to: '/admin/orders?delivery=pending',
        iconPaths: [
          'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4'
        ]
      },
      {
        title: 'Órdenes archivadas',
        to: '/admin/orders/archived',
        iconPaths: [
          'M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z'
        ]
      },
      {
        title: 'Gastos',
        to: '/admin/expenses',
        iconPaths: [
          'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z'
        ]
      },
      {
        title: 'Reporte de ventas',
        to: '/admin/reports/sales',
        iconPaths: [
          'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
        ]
      },
      {
        title: 'Estado de resultados',
        to: '/admin/reports/profit-loss',
        iconPaths: [
          'M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z'
        ]
      },
      {
        title: 'Flujo de efectivo',
        to: '/admin/reports/cash-flow',
        iconPaths: [
          'M3 17l6-6 4 4 8-8M14 7h7v7'
        ]
      },
      {
        title: 'Servicios',
        to: '/admin/services',
        iconPaths: [
          'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'
        ]
      },
      {
        title: 'Tipos de servicio',
        to: '/admin/service-types',
        iconPaths: [
          'M4 6h16M4 10h16M4 14h16M4 18h16'
        ]
      },
      {
        title: 'Metas de venta',
        to: '/admin/sales-targets',
        iconPaths: [
          'M3 21V4m0 0h13l-2 4 2 4H3'
        ]
      },
      {
        title: 'Cuentas por cobrar',
        to: '/admin/reports/receivables',
        iconPaths: [
          'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
      {
        title: 'Líneas de orden',
        to: '/admin/order-lines',
        iconPaths: [
          'M4 6h16M4 10h16M4 14h16M4 18h16'
        ]
      },
      {
        title: 'Listas de precios',
        to: '/admin/pricelists',
        iconPaths: [
          'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z'
        ]
      },
      {
        title: 'Métodos de Pago',
        to: '/admin/payment-methods',
        iconPaths: [
          'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z'
        ]
      },
      {
        title: 'Presupuestos de gasto',
        to: '/admin/expense-budgets',
        iconPaths: [
          'M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z',
          'M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z'
        ]
      },
      {
        title: 'Categorías de gasto',
        to: '/admin/expense-categories',
        iconPaths: [
          'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z'
        ]
      },
    ]
  },
  {
    id: 'storefront',
    title: 'Tienda en línea',
    accentColor: 'violet',
    items: [
      {
        title: 'Ajustes de tienda',
        to: '/admin/storefront',
        exact: true,
        iconPaths: [
          'M13.7 4.6a2 2 0 00-3.4 0l-.4.7a2 2 0 01-1.8 1l-.8-.1a2 2 0 00-2.2 2.2l.1.8a2 2 0 01-1 1.8l-.7.4a2 2 0 000 3.4l.7.4a2 2 0 011 1.8l-.1.8a2 2 0 002.2 2.2l.8-.1a2 2 0 011.8 1l.4.7a2 2 0 003.4 0l.4-.7a2 2 0 011.8-1l.8.1a2 2 0 002.2-2.2l-.1-.8a2 2 0 011-1.8l.7-.4a2 2 0 000-3.4l-.7-.4a2 2 0 01-1-1.8l.1-.8a2 2 0 00-2.2-2.2l-.8.1a2 2 0 01-1.8-1l-.4-.7z',
          'M15 12a3 3 0 11-6 0 3 3 0 016 0z'
        ]
      },
      {
        title: 'Cupones',
        to: '/admin/storefront/coupons',
        iconPaths: [
          'M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z'
        ]
      },
      {
        title: 'Métodos de envío',
        to: '/admin/storefront/shipping-methods',
        iconPaths: [
          'M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.6a1 1 0 01.9.55L19.6 11H21a1 1 0 011 1v4a1 1 0 01-1 1h-1m-6 0a2 2 0 104 0m-4 0H9m10 0a2 2 0 11-4 0'
        ]
      },
      {
        title: 'Analítica',
        to: '/admin/storefront/analytics',
        iconPaths: [
          'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
        ]
      },
    ]
  },
  {
    id: 'website',
    title: 'Sitio web',
    accentColor: 'sky',
    items: [
      {
        title: 'Ajustes del sitio',
        to: '/admin/website',
        exact: true,
        iconPaths: [
          'M12 21a9 9 0 100-18 9 9 0 000 18zm0-18c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9m0-18C9.5 5.5 8.5 8.5 8.5 12s1 6.5 3.5 9M3 12h18'
        ]
      },
      {
        title: 'Páginas',
        to: '/admin/website/pages',
        iconPaths: [
          'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.6a1 1 0 01.7.3l5.4 5.4a1 1 0 01.3.7V19a2 2 0 01-2 2z'
        ]
      },
      {
        title: 'Menús',
        to: '/admin/website/menus',
        iconPaths: ['M4 6h16M4 12h16M4 18h16']
      },
      {
        title: 'Blog',
        to: '/admin/website/blog/posts',
        iconPaths: [
          'M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z'
        ]
      },
      {
        title: 'Categorías',
        to: '/admin/website/blog/categories',
        iconPaths: ['M7 7h.01M3 5a2 2 0 012-2h5.6a2 2 0 011.4.6l8.4 8.4a2 2 0 010 2.8l-5.6 5.6a2 2 0 01-2.8 0L3.6 12A2 2 0 013 10.6V5z']
      },
      {
        title: 'Etiquetas',
        to: '/admin/website/blog/tags',
        iconPaths: ['M7 20l4-16m2 16l4-16M6 9h14M4 15h14']
      },
      {
        title: 'Autores',
        to: '/admin/website/blog/authors',
        iconPaths: ['M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z']
      },
      {
        title: 'Comentarios',
        to: '/admin/website/blog/comments',
        iconPaths: ['M8 10h.01M12 10h.01M16 10h.01M21 12a8 8 0 01-11.6 7.1L4 20l1-4.2A8 8 0 1121 12z']
      },
      {
        title: 'Medios',
        to: '/admin/website/media',
        iconPaths: ['M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01']
      },
      {
        title: 'Galerías',
        to: '/admin/website/galleries',
        iconPaths: ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z']
      },
      {
        title: 'Mensajes',
        to: '/admin/website/submissions',
        iconPaths: ['M3 8l7.9 5.3a2 2 0 002.2 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z']
      },
      {
        title: 'Redirecciones',
        to: '/admin/website/redirects',
        iconPaths: ['M13 5l7 7-7 7M5 12h15']
      },
    ]
  },
  {
    id: 'pos',
    title: 'Punto de Venta',
    accentColor: 'fuchsia',
    items: [
      {
        title: 'Terminal POS',
        to: '/pos',
        iconPaths: [
          'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z'
        ]
      },
      {
        title: 'Cajas',
        to: '/admin/pos/registers',
        iconPaths: [
          'M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z'
        ]
      },
      {
        title: 'Sesiones de caja',
        to: '/admin/pos/sessions',
        iconPaths: [
          'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
    ]
  },
  {
    id: 'inventario',
    title: 'Inventario',
    accentColor: 'orange',
    items: [
      {
        title: 'Inventario',
        to: '/admin/inventory',
        exact: true,
        iconPaths: [
          'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'
        ]
      },
      {
        title: 'Por reabastecer',
        to: '/admin/inventory/restock',
        iconPaths: [
          'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z'
        ]
      },
      {
        title: 'Conteo físico',
        to: '/admin/inventory/counts',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4'
        ]
      },
      {
        title: 'Productos',
        to: '/admin/products',
        iconPaths: [
          'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4'
        ]
      },
      {
        title: 'Almacenes',
        to: '/admin/warehouses',
        iconPaths: [
          'M3 7l9-4 9 4-9 4-9-4z',
          'M3 7v10l9 4 9-4V7'
        ]
      },
      {
        title: 'Movimientos',
        to: '/admin/pickings',
        iconPaths: [
          'M8 7h12m0 0l-4-4m4 4l-4 4',
          'M16 17H4m0 0l4-4m-4 4l4 4'
        ]
      },
      {
        title: 'Líneas de picking',
        to: '/admin/picking-lines',
        iconPaths: [
          'M4 6h16M4 12h16M4 18h16',
          'M9 6v12M15 6v12'
        ]
      },
    ]
  },
  {
    id: 'proyectos',
    title: 'Proyectos',
    accentColor: 'violet',
    items: [
      {
        title: 'Proyectos',
        to: '/admin/projects',
        iconPaths: [
          'M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z',
          'M12 11v6m-3-3h6'
        ]
      },
      {
        title: 'Tareas',
        to: '/admin/tasks',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2',
          'M9 14l2 2 4-4'
        ]
      },
      {
        title: 'Mis horas',
        to: '/admin/timesheets',
        iconPaths: [
          'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
    ]
  },
  {
    id: 'aprobaciones',
    title: 'Aprobaciones',
    accentColor: 'amber',
    items: [
      {
        title: 'Solicitudes',
        to: '/admin/approval-requests',
        iconPaths: [
          'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
          'M12 8v4l3 3'
        ]
      },
      {
        title: 'Tablero',
        to: '/admin/approval-dashboard',
        iconPaths: ['M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z']
      },
      {
        title: 'Flujos',
        to: '/admin/approval-flows',
        iconPaths: ['M4 6h16M4 12h10M4 18h6', 'M17 15l3 3-3 3']
      },
      {
        title: 'Categorías',
        to: '/admin/approval-categories',
        iconPaths: [
          'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z'
        ]
      },
      {
        title: 'Aprobadores',
        to: '/admin/approval-managers',
        iconPaths: [
          'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m8 0H8m8 0v2a2 2 0 01-2 2H10a2 2 0 01-2-2V8m8 0V6',
          'M12 12a3 3 0 110-6 3 3 0 010 6z'
        ]
      },
      {
        title: 'Configuración',
        to: '/admin/approval-settings',
        iconPaths: [
          'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
          'M15 12a3 3 0 11-6 0 3 3 0 016 0z'
        ]
      },
    ]
  },
  {
    id: 'recursos-humanos',
    title: 'Recursos Humanos',
    accentColor: 'rose',
    items: [
      {
        title: 'Empleados',
        to: '/admin/employees',
        iconPaths: [
          'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2'
        ]
      },
      {
        title: 'Departamentos',
        to: '/admin/departments',
        iconPaths: [
          'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'
        ]
      },
      {
        title: 'Asistencias',
        to: '/admin/attendances',
        exact: true,
        iconPaths: [
          'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
      {
        title: 'Reporte de asistencias',
        to: '/admin/attendances/report',
        iconPaths: [
          'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'
        ]
      },
      {
        title: 'Inasistencias',
        to: '/admin/absences',
        iconPaths: [
          'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636'
        ]
      },
      {
        title: 'Vacaciones y permisos',
        to: '/admin/leaves',
        iconPaths: [
          'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z'
        ]
      },
      {
        title: 'Saldos de vacaciones',
        to: '/admin/leave-allocations',
        iconPaths: [
          'M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3'
        ]
      },
      {
        title: 'Tipos de ausencia',
        to: '/admin/leave-types',
        iconPaths: [
          'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z'
        ]
      },
      {
        title: 'Horarios',
        to: '/admin/work-schedules',
        iconPaths: [
          'M4 6h16M4 10h16M4 14h16M4 18h16'
        ]
      },
      {
        title: 'Días festivos',
        to: '/admin/holidays',
        iconPaths: [
          'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z'
        ]
      },
      {
        title: 'Kioscos',
        to: '/admin/kiosks',
        iconPaths: [
          'M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z'
        ]
      },
    ]
  },
  {
    id: 'nomina',
    title: 'Nómina',
    accentColor: 'emerald',
    items: [
      {
        title: 'Periodos de nómina',
        to: '/admin/payroll',
        exact: true,
        iconPaths: [
          'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z'
        ]
      },
      {
        title: 'Salarios',
        to: '/admin/salaries',
        iconPaths: [
          'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
        ]
      },
      {
        title: 'Mis recibos',
        to: '/admin/payroll/my-payslips',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2'
        ]
      },
      {
        title: 'Configuración fiscal',
        to: '/admin/payroll/settings',
        iconPaths: [
          'M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4'
        ]
      },
    ]
  },
  {
    id: 'sistema',
    separator: true,
    items: [
      {
        title: 'Equipo',
        to: '/admin/team',
        iconPaths: [
          'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-7a4 4 0 11-8 0 4 4 0 018 0zm6 3a3 3 0 11-6 0 3 3 0 016 0z'
        ]
      },
      {
        title: 'Mis empresas',
        to: '/admin/companies',
        iconPaths: [
          'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'
        ]
      },
      {
        title: 'Manual',
        to: '/manual',
        iconPaths: [
          'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'
        ]
      },
      {
        title: 'Configuración',
        to: '/admin/settings',
        iconPaths: [
          'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
          'M15 12a3 3 0 11-6 0 3 3 0 016 0z'
        ]
      },
      {
        title: 'Notificaciones',
        to: '/admin/notifications',
        iconPaths: [
          'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'
        ]
      },
      {
        title: 'Exportar datos',
        to: '/admin/data-export',
        iconPaths: [
          'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4'
        ]
      },
      {
        title: 'Bitácora de auditoría',
        to: '/admin/audit-log',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01'
        ]
      },
    ]
  }
]

const collapsedGroups = ref<Record<string, boolean>>(
  Object.fromEntries(menuGroups.filter(g => g.title).map(g => [g.id, true]))
)

const isGroupCollapsed = (groupId: string): boolean => {
  return collapsedGroups.value[groupId] ?? false
}

const toggleGroup = (groupId: string) => {
  collapsedGroups.value[groupId] = !isGroupCollapsed(groupId)
}

const isGroupActive = (group: MenuGroup): boolean => {
  return group.items.some(item => isMenuItemActive(item))
}

watch(() => route.path, () => {
  menuGroups.forEach(group => {
    if (group.title && isGroupActive(group)) {
      collapsedGroups.value[group.id] = false
    }
  })
}, { immediate: true })

// Handlers para el Avatar dropdown
const handleProfile = () => {
  navigateTo('/admin/profile')
}

const { signOut } = useSupabaseAuth()

const handleLogout = async () => {
  await signOut()
  await navigateTo('/')
}
</script>

<template>
  <div class="min-h-screen bg-slate-100">
    <!-- Mobile Menu Overlay -->
    <Transition
      enter-active-class="transition-opacity duration-300"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-300"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isMobileMenuOpen"
        class="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden"
        @click="toggleMobileMenu"
      />
    </Transition>

    <!-- Sidebar -->
    <aside
      :class="[
        'fixed top-0 left-0 z-50 h-screen flex flex-col bg-white border-r border-slate-200 transition-all duration-300 ease-in-out',
        // Desktop: colapsado o expandido
        isSidebarCollapsed ? 'lg:w-20' : 'lg:w-64',
        // Mobile: mostrar/ocultar
        isMobileMenuOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
      ]"
    >
      <!-- Logo Header -->
      <div class="flex items-center justify-between h-16 px-4 border-b border-slate-200">
        <NuxtLink
          to="/admin"
          class="flex items-center gap-2.5 group overflow-hidden"
        >
          <div class="w-9 h-9 min-w-[36px] bg-gradient-to-br from-indigo-500 to-violet-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/25 group-hover:shadow-indigo-500/40 transition-shadow">
            <span class="text-white font-bold text-sm">FB</span>
          </div>
          <Transition
            enter-active-class="transition-all duration-300"
            enter-from-class="opacity-0 -translate-x-4"
            enter-to-class="opacity-100 translate-x-0"
            leave-active-class="transition-all duration-200"
            leave-from-class="opacity-100 translate-x-0"
            leave-to-class="opacity-0 -translate-x-4"
          >
            <span
              v-if="!isSidebarCollapsed"
              class="text-xl font-semibold text-slate-900 whitespace-nowrap"
            >
              Flowbit
            </span>
          </Transition>
        </NuxtLink>

        <!-- Close button mobile -->
        <button
          type="button"
          class="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          @click="toggleMobileMenu"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Navigation Menu -->
      <nav class="flex-1 min-h-0 overflow-y-auto py-3">
        <div
          v-for="group in menuGroups"
          :key="group.id"
        >
          <!-- Línea separadora antes del grupo sistema -->
          <div
            v-if="group.separator"
            class="mx-4 my-2 border-t border-slate-100"
          />

          <!-- Cabecera de grupo (solo sidebar expandido) -->
          <button
            v-if="group.title && !isSidebarCollapsed"
            type="button"
            class="group/hdr w-full flex items-center justify-between px-4 py-1 mt-3 mb-0.5 hover:bg-slate-50 rounded-lg transition-colors"
            @click="toggleGroup(group.id)"
          >
            <div class="flex items-center gap-2">
              <div
                :class="['w-1 h-3.5 rounded-full flex-shrink-0', groupAccentClasses[group.accentColor!]?.bar ?? 'bg-slate-300']"
              />
              <span
                :class="[
                  'text-[10px] font-bold uppercase tracking-[0.12em] transition-colors',
                  isGroupActive(group)
                    ? (groupAccentClasses[group.accentColor!]?.text ?? 'text-slate-700')
                    : 'text-slate-400 group-hover/hdr:text-slate-600'
                ]"
              >
                {{ group.title }}
              </span>
            </div>
            <svg
              :class="[
                'w-3.5 h-3.5 text-slate-300 group-hover/hdr:text-slate-400 transition-transform duration-200',
                isGroupCollapsed(group.id) ? '-rotate-90' : ''
              ]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <!-- Separador de grupo en sidebar colapsado (punto de color) -->
          <div
            v-else-if="group.title && isSidebarCollapsed"
            class="flex justify-center py-2 mt-1"
          >
            <div
              :class="['w-1.5 h-1.5 rounded-full', groupAccentClasses[group.accentColor!]?.dot ?? 'bg-slate-300']"
            />
          </div>

          <!-- Items del grupo -->
          <div
            v-show="!group.title || isSidebarCollapsed || !isGroupCollapsed(group.id)"
            class="px-2 space-y-0.5"
            :class="group.title && !isSidebarCollapsed ? 'pb-1' : 'py-1'"
          >
            <NuxtLink
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              :title="isSidebarCollapsed ? item.title : undefined"
              :class="[
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
                isSidebarCollapsed ? 'justify-center' : '',
                isMenuItemActive(item)
                  ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              ]"
            >
              <svg class="w-5 h-5 min-w-[20px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  v-for="(path, index) in item.iconPaths"
                  :key="index"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  :d="path"
                />
              </svg>
              <Transition
                enter-active-class="transition-all duration-300"
                enter-from-class="opacity-0"
                enter-to-class="opacity-100"
                leave-active-class="transition-all duration-200"
                leave-from-class="opacity-100"
                leave-to-class="opacity-0"
              >
                <span v-if="!isSidebarCollapsed" class="whitespace-nowrap">
                  {{ item.title }}
                </span>
              </Transition>
            </NuxtLink>
          </div>
        </div>
      </nav>

      <!-- Collapse Toggle Button (Desktop only) -->
      <div class="hidden lg:block p-3 border-t border-slate-200">
        <button
          type="button"
          :class="[
            'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all duration-200',
            isSidebarCollapsed ? 'justify-center' : ''
          ]"
          @click="toggleSidebarCollapse"
        >
          <svg
            :class="[
              'w-5 h-5 transition-transform duration-300',
              isSidebarCollapsed ? 'rotate-180' : ''
            ]"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
          </svg>
          <Transition
            enter-active-class="transition-all duration-300"
            enter-from-class="opacity-0"
            enter-to-class="opacity-100"
            leave-active-class="transition-all duration-200"
            leave-from-class="opacity-100"
            leave-to-class="opacity-0"
          >
            <span v-if="!isSidebarCollapsed" class="whitespace-nowrap">
              Colapsar menú
            </span>
          </Transition>
        </button>
      </div>
    </aside>

    <!-- Main Content Wrapper -->
    <div
      :class="[
        'transition-all duration-300 ease-in-out',
        isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-64'
      ]"
    >
      <!-- Top Header -->
      <header class="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div class="flex items-center justify-between h-16 px-4 sm:px-6">
          <!-- Left: Mobile menu button + Breadcrumb -->
          <div class="flex items-center gap-4">
            <!-- Mobile menu button -->
            <button
              type="button"
              class="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              @click="toggleMobileMenu"
            >
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <!-- Page title / Breadcrumb slot -->
            <div class="hidden sm:block">
              <h1 class="text-lg font-semibold text-slate-900">
                <slot name="header-title">Panel de Administración</slot>
              </h1>
            </div>
          </div>

          <!-- Right: Notificaciones (tareas) + empresa + Avatar -->
          <div class="flex items-center gap-3">
            <!-- Búsqueda global (paleta de comandos) -->
            <button
              type="button"
              class="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500 transition-all hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2"
              :title="`Buscar (${commandShortcutLabel})`"
              aria-label="Abrir búsqueda global"
              @click="isCommandPaletteOpen = true"
            >
              <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
              </svg>
              <span class="hidden text-sm md:inline">Buscar</span>
              <kbd class="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-xs text-slate-400 lg:inline">{{ commandShortcutLabel }}</kbd>
            </button>

            <!-- Manual de usuario -->
            <NuxtLink
              to="/manual"
              class="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-all hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2"
              title="Manual de usuario"
              aria-label="Abrir manual de usuario"
            >
              <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </NuxtLink>

            <!-- Tareas asignadas + solicitudes por aprobar -->
            <div ref="taskNotifRef" class="relative">
              <button
                type="button"
                class="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-all hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                :title="'Tareas, seguimientos y solicitudes pendientes'"
                :aria-expanded="isTaskNotifOpen"
                aria-haspopup="true"
                aria-label="Tareas asignadas, actividades de seguimiento y solicitudes de aprobación pendientes"
                @click.stop="toggleTaskNotif"
              >
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                <span
                  v-if="taskNotifBadgeTotal > 0"
                  class="absolute -right-0.5 -top-0.5 min-h-[1.125rem] min-w-[1.125rem] rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm flex items-center justify-center tabular-nums"
                >
                  {{ notificationBadgeLabel }}
                </span>
              </button>

              <Transition
                enter-active-class="transition duration-200 ease-out"
                enter-from-class="opacity-0 scale-95 -translate-y-1"
                enter-to-class="opacity-100 scale-100 translate-y-0"
                leave-active-class="transition duration-150 ease-in"
                leave-from-class="opacity-100 scale-100 translate-y-0"
                leave-to-class="opacity-0 scale-95 -translate-y-1"
              >
                <div
                  v-if="isTaskNotifOpen"
                  class="fixed top-16 left-2 right-2 sm:absolute sm:top-auto sm:left-auto sm:right-0 sm:mt-2 sm:w-[min(100vw-2rem,22rem)] max-h-[min(70vh,30rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-200/50 z-50 flex flex-col"
                >
                  <div class="border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 to-violet-50/60 px-4 py-3">
                    <p class="text-sm font-semibold text-slate-800">
                      Tu bandeja en esta empresa
                    </p>
                    <p class="mt-0.5 text-xs text-slate-500">
                      Tareas, misiones y actividades de seguimiento donde eres responsable, y solicitudes donde eres aprobador asignado.
                    </p>
                  </div>

                  <div class="flex-1 overflow-y-auto p-2 space-y-4">
                    <template v-if="!partner">
                      <p class="px-3 py-6 text-center text-sm text-slate-500 leading-relaxed">
                        No hay un partner vinculado a tu cuenta. Asignaciones no disponibles hasta vincular tu usuario.
                      </p>
                    </template>
                    <template v-else-if="isLoadingAssignedTasks">
                      <div class="flex justify-center py-10">
                        <div class="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
                      </div>
                    </template>
                    <template v-else>
                      <div>
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Tareas
                        </p>
                        <template v-if="visibleAssignedTasks.length === 0">
                          <p class="px-3 py-4 text-center text-sm text-slate-500">
                            No tienes tareas asignadas en esta empresa.
                          </p>
                        </template>
                        <ul v-else class="space-y-1">
                          <li v-for="task in visibleAssignedTasks" :key="task.id ?? ''">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-indigo-100 hover:bg-indigo-50/60"
                              @click="openTaskDetailFromNotif(task)"
                            >
                              <p class="text-sm font-medium text-slate-900 line-clamp-2">
                                {{ task.name }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ task.project_code ? `${task.project_code} · ` : '' }}{{ task.project_name ?? 'Proyecto' }}
                              </p>
                              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                                  {{ taskStatusLabels[task.status ?? 'pending'] ?? task.status }}
                                </span>
                                <span
                                  v-if="task.is_overdue && task.status !== 'completed' && task.status !== 'cancelled'"
                                  class="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                                >
                                  Atrasada
                                </span>
                                <span v-if="task.due_date" class="text-[10px] text-slate-400">
                                  Vence {{ formatTaskDueShort(task.due_date) }}
                                </span>
                              </div>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div v-if="missionsPreview.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Misiones de Valle Bit
                        </p>
                        <ul class="space-y-1">
                          <li v-for="mission in missionsPreview" :key="mission.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-fuchsia-100 hover:bg-fuchsia-50/60"
                              @click="openMissionFromNotif"
                            >
                              <p class="text-sm font-medium text-slate-900 line-clamp-2">
                                {{ mission.title }}
                              </p>
                              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span class="rounded-md bg-fuchsia-100 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-800">
                                  {{ missionDifficultyLabel(mission.difficulty) }}
                                </span>
                                <span
                                  v-if="isMissionOverdue(mission, localDateKey())"
                                  class="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                                >
                                  Atrasada
                                </span>
                                <span class="text-[10px] text-slate-400">
                                  {{ missionDueLabel(mission, localDateKey()) }}
                                </span>
                              </div>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div v-if="budgetAlertsPreview.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Presupuestos del mes
                        </p>
                        <ul class="space-y-1">
                          <li v-for="alert in budgetAlertsPreview" :key="alert.categoryId">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-amber-100 hover:bg-amber-50/60"
                              @click="openBudgetAlertFromNotif"
                            >
                              <p class="text-sm font-medium text-slate-900">
                                {{ alert.categoryName }}
                                {{ alert.threshold === 100 ? 'agotó su presupuesto' : 'llegó al 80 % del presupuesto' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ formatBudgetMoney(alert.spent) }} de {{ formatBudgetMoney(alert.budget) }}
                              </p>
                              <span
                                class="mt-1.5 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                                :class="alert.threshold === 100 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'"
                              >
                                {{ Math.round(alert.usage) }} % usado
                              </span>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div v-if="quoteResponsesPreview.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Cotizaciones respondidas
                        </p>
                        <ul class="space-y-1">
                          <li v-for="notice in quoteResponsesPreview" :key="notice.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-emerald-100 hover:bg-emerald-50/60"
                              @click="openQuoteResponseFromNotif(notice)"
                            >
                              <p class="text-sm font-medium text-slate-900">
                                {{ notice.name ?? 'Cotización' }}
                                {{ notice.quote_status === 'accepted' ? 'aceptada' : 'rechazada' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ notice.quote_response_name ?? 'Cliente' }} · {{ formatActivityScheduleShort(notice.quote_responded_at) }}
                              </p>
                              <span
                                class="mt-1.5 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                                :class="notice.quote_status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'"
                              >
                                {{ notice.quote_status === 'accepted' ? 'Orden confirmada' : 'Revisar motivo' }}
                              </span>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div v-if="expiringQuotesPreview.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Cotizaciones por vencer
                        </p>
                        <ul class="space-y-1">
                          <li v-for="notice in expiringQuotesPreview" :key="notice.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-amber-100 hover:bg-amber-50/60"
                              @click="openExpiringQuoteFromNotif(notice)"
                            >
                              <p class="text-sm font-medium text-slate-900">
                                {{ notice.name ?? 'Cotización' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ notice.customer_name ?? 'Cliente' }} · {{ notice.quote_viewed_at ? 'La abrió y no ha respondido' : 'Aún no la abre' }}
                              </p>
                              <span class="mt-1.5 inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                {{ quoteExpiryLabel(quoteDaysLeft(notice.quote_valid_until) ?? 0) }}
                              </span>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div v-if="serviceSummary.pending.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Cargos de servicios por revisar
                        </p>
                        <ul class="space-y-1">
                          <li v-for="charge in serviceSummary.pending" :key="charge.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-indigo-100 hover:bg-indigo-50/60"
                              @click="openServiceNoticeFromNotif(`/admin/orders/${charge.order_id}`)"
                            >
                              <p class="text-sm font-medium text-slate-900">
                                {{ charge.order_name ?? 'Orden' }} · {{ charge.partner_name ?? 'Cliente' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ charge.contract_number }} · {{ charge.contract_name }}
                              </p>
                              <span class="mt-1.5 inline-block rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                                En borrador: confirma para cobrar
                              </span>
                            </button>
                          </li>
                        </ul>
                        <button
                          v-if="serviceSummary.pendingCount > serviceSummary.pending.length"
                          type="button"
                          class="mt-1 px-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                          @click="openServiceNoticeFromNotif('/admin/services')"
                        >
                          y {{ serviceSummary.pendingCount - serviceSummary.pending.length }} más →
                        </button>
                      </div>

                      <div v-if="serviceSummary.expiring.length > 0" class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Servicios por vencer
                        </p>
                        <ul class="space-y-1">
                          <li v-for="notice in serviceSummary.expiring" :key="notice.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-amber-100 hover:bg-amber-50/60"
                              @click="openServiceNoticeFromNotif(`/admin/services/${notice.id}`)"
                            >
                              <p class="text-sm font-medium text-slate-900">
                                {{ notice.contract_number }} · {{ notice.partner_name ?? 'Cliente' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">{{ notice.name }}</p>
                              <span class="mt-1.5 inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                {{ serviceExpiryLabel(notice.end_date, serviceNoticeToday) }}
                              </span>
                            </button>
                          </li>
                        </ul>
                        <button
                          v-if="serviceSummary.expiringCount > serviceSummary.expiring.length"
                          type="button"
                          class="mt-1 px-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                          @click="openServiceNoticeFromNotif('/admin/services')"
                        >
                          y {{ serviceSummary.expiringCount - serviceSummary.expiring.length }} más →
                        </button>
                      </div>

                      <div class="border-t border-slate-100 pt-3">
                        <p class="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Seguimientos CRM
                        </p>
                        <template v-if="visibleCrmActivities.length === 0">
                          <p class="px-3 py-4 text-center text-sm text-slate-500">
                            No tienes actividades de seguimiento asignadas.
                          </p>
                        </template>
                        <ul v-else class="space-y-1">
                          <li v-for="activity in visibleCrmActivities" :key="activity.id ?? ''">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-sky-100 hover:bg-sky-50/60"
                              @click="openCrmActivityFromNotif(activity)"
                            >
                              <p class="text-sm font-medium text-slate-900 line-clamp-2">
                                {{ activity.title ?? 'Actividad CRM' }}
                              </p>
                              <p class="mt-0.5 text-xs text-slate-500 truncate">
                                {{ activity.lead_name ?? 'Lead' }}
                              </p>
                              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span class="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                                  {{ activityTypeLabels[activity.type ?? 'task'] ?? activity.type ?? 'Actividad' }}
                                </span>
                                <span
                                  v-if="activity.status === 'overdue'"
                                  class="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                                >
                                  Atrasada
                                </span>
                                <span v-if="activity.scheduled_at" class="text-[10px] text-slate-400">
                                  Programada {{ formatActivityScheduleShort(activity.scheduled_at) }}
                                </span>
                              </div>
                            </button>
                          </li>
                        </ul>
                      </div>

                      <div class="border-t border-slate-100 pt-3">
                        <div class="flex items-center justify-between px-2 pb-1.5">
                          <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Aprobaciones
                          </p>
                          <button
                            v-if="pendingApprovalsPreview.some(a => !a.actionable)"
                            type="button"
                            class="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                            @click="markAllApprovalNotificationsRead"
                          >
                            Marcar leídos
                          </button>
                        </div>
                        <template v-if="pendingApprovalsPreview.length === 0">
                          <p class="px-3 py-4 text-center text-sm text-slate-500">
                            Sin avisos de aprobaciones.
                          </p>
                        </template>
                        <ul v-else class="space-y-1">
                          <li v-for="activity in pendingApprovalsPreview" :key="activity.id">
                            <button
                              type="button"
                              class="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition hover:border-violet-100 hover:bg-violet-50/60"
                              @click="openApprovalDetailFromNotif(activity)"
                            >
                              <p class="text-sm font-medium text-slate-900 line-clamp-2">
                                {{ activity.title }}
                              </p>
                              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span class="rounded-md px-1.5 py-0.5 text-[10px] font-semibold" :class="approvalActivityBadge(activity)">
                                  {{ approvalActivityLabel(activity.kind) }}
                                </span>
                                <span class="text-[10px] text-slate-500">
                                  {{ formatTaskDueShort(activity.scheduled_at) }}
                                </span>
                              </div>
                            </button>
                          </li>
                        </ul>
                      </div>
                    </template>
                  </div>

                  <div class="border-t border-slate-100 px-3 py-2 bg-slate-50/80">
                    <NuxtLink
                      to="/admin/agenda"
                      class="block text-center text-xs font-semibold text-indigo-700 hover:text-indigo-900 py-1.5 rounded-lg hover:bg-white"
                      @click="closeTaskNotif"
                    >
                      Ver agenda
                    </NuxtLink>
                  </div>
                </div>
              </Transition>
            </div>

            <!-- Invitaciones recibidas -->
            <div ref="invitationsRef" class="relative">
              <button
                type="button"
                class="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-all hover:border-fuchsia-200 hover:bg-fuchsia-50 hover:text-fuchsia-700 focus:outline-none focus:ring-2 focus:ring-fuchsia-500 focus:ring-offset-2"
                :title="'Invitaciones recibidas'"
                :aria-expanded="isInvitationsOpen"
                aria-haspopup="true"
                aria-label="Invitaciones recibidas"
                @click.stop="toggleInvitationsDropdown"
              >
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span
                  v-if="pendingInvitationCount > 0"
                  class="absolute -right-0.5 -top-0.5 min-h-[1.125rem] min-w-[1.125rem] rounded-full bg-gradient-to-br from-fuchsia-500 to-violet-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm flex items-center justify-center tabular-nums"
                >
                  {{ invitationsBadgeLabel }}
                </span>
              </button>

              <Transition
                enter-active-class="transition duration-200 ease-out"
                enter-from-class="opacity-0 scale-95 -translate-y-1"
                enter-to-class="opacity-100 scale-100 translate-y-0"
                leave-active-class="transition duration-150 ease-in"
                leave-from-class="opacity-100 scale-100 translate-y-0"
                leave-to-class="opacity-0 scale-95 -translate-y-1"
              >
                <div
                  v-if="isInvitationsOpen"
                  class="fixed top-16 left-2 right-2 sm:absolute sm:top-auto sm:left-auto sm:right-0 sm:mt-2 sm:w-[min(100vw-2rem,22rem)] max-h-[min(70vh,28rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-200/50 z-50 flex flex-col"
                >
                  <div class="border-b border-slate-100 bg-gradient-to-r from-fuchsia-50/80 to-violet-50/60 px-4 py-3">
                    <p class="text-sm font-semibold text-slate-800">
                      Invitaciones recibidas
                    </p>
                    <p class="mt-0.5 text-xs text-slate-500">
                      Empresas que te invitaron a unirte.
                    </p>
                  </div>

                  <div class="flex-1 overflow-y-auto p-2">
                    <template v-if="!partner">
                      <p class="px-3 py-6 text-center text-sm text-slate-500 leading-relaxed">
                        No hay un partner vinculado a tu cuenta.
                      </p>
                    </template>
                    <template v-else-if="isLoadingInvitations && invitationsPreview.length === 0">
                      <div class="flex justify-center py-10">
                        <div class="h-8 w-8 animate-spin rounded-full border-2 border-fuchsia-500 border-t-transparent" />
                      </div>
                    </template>
                    <template v-else-if="invitationsPreview.length === 0">
                      <p class="px-3 py-8 text-center text-sm text-slate-500">
                        No tienes invitaciones pendientes.
                      </p>
                    </template>
                    <ul v-else class="space-y-2">
                      <li
                        v-for="inv in invitationsPreview"
                        :key="inv.relationship_id"
                        class="rounded-lg border border-slate-100 px-3 py-2.5 hover:border-fuchsia-100 hover:bg-fuchsia-50/40 transition-colors"
                      >
                        <div class="flex items-start gap-2.5">
                          <div class="flex-shrink-0 mt-0.5">
                            <img
                              v-if="inv.company_logo_url"
                              :src="inv.company_logo_url"
                              :alt="inv.company_name"
                              class="w-9 h-9 rounded-lg object-cover ring-1 ring-slate-200"
                            />
                            <div
                              v-else
                              class="w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-600 flex items-center justify-center text-white font-bold text-sm"
                            >
                              {{ (inv.company_display_name || inv.company_name).charAt(0).toUpperCase() }}
                            </div>
                          </div>
                          <div class="min-w-0 flex-1">
                            <p class="text-sm font-semibold text-slate-900 truncate">
                              {{ inv.company_display_name || inv.company_name }}
                            </p>
                            <p class="mt-0.5 text-xs text-slate-500 truncate">
                              Rol: {{ invitationRoleLabels[inv.role] }}
                              <span v-if="inv.invited_by_name"> · {{ inv.invited_by_name }}</span>
                            </p>
                            <div class="mt-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-gradient-to-r from-indigo-500 to-fuchsia-600 hover:from-indigo-600 hover:to-fuchsia-700 transition-all disabled:opacity-60"
                                :disabled="respondingInvitationId === inv.relationship_id"
                                @click="respondInvitationFromHeader(inv.relationship_id, true)"
                              >
                                Aceptar
                              </button>
                              <button
                                type="button"
                                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors disabled:opacity-60"
                                :disabled="respondingInvitationId === inv.relationship_id"
                                @click="respondInvitationFromHeader(inv.relationship_id, false)"
                              >
                                Rechazar
                              </button>
                            </div>
                          </div>
                        </div>
                      </li>
                    </ul>
                  </div>

                  <div class="border-t border-slate-100 px-3 py-2 bg-slate-50/80">
                    <NuxtLink
                      to="/admin/invitations"
                      class="block text-center text-xs font-semibold text-fuchsia-700 hover:text-fuchsia-900 py-1.5 rounded-lg hover:bg-white"
                      @click="closeInvitations"
                    >
                      Ver todas las invitaciones
                    </NuxtLink>
                  </div>
                </div>
              </Transition>
            </div>

            <!-- Company Selector -->
            <div ref="companySelectorRef" class="relative">
              <button
                type="button"
                class="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                @click="toggleCompanySelector"
              >
                <!-- Company Icon -->
                <div class="w-6 h-6 rounded-md bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center flex-shrink-0">
                  <span class="text-white text-xs font-semibold">
                    {{ selectedCompany?.name?.charAt(0) || 'C' }}
                  </span>
                </div>
                <!-- Company Name -->
                <span class="hidden sm:block text-sm font-medium text-slate-700 max-w-[120px] truncate">
                  {{ selectedCompany?.name || 'Seleccionar' }}
                </span>
                <!-- Chevron -->
                <svg
                  :class="[
                    'w-4 h-4 text-slate-400 transition-transform duration-200',
                    isCompanySelectorOpen ? 'rotate-180' : ''
                  ]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              <!-- Dropdown Menu -->
              <Transition
                enter-active-class="transition duration-200 ease-out"
                enter-from-class="opacity-0 scale-95 -translate-y-1"
                enter-to-class="opacity-100 scale-100 translate-y-0"
                leave-active-class="transition duration-150 ease-in"
                leave-from-class="opacity-100 scale-100 translate-y-0"
                leave-to-class="opacity-0 scale-95 -translate-y-1"
              >
                <div
                  v-if="isCompanySelectorOpen"
                  class="fixed top-16 left-2 right-2 sm:absolute sm:top-auto sm:left-auto sm:right-0 sm:mt-2 sm:w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50"
                >
                  <!-- Header -->
                  <div class="px-3 py-2 border-b border-slate-100">
                    <p class="text-xs font-medium text-slate-500 uppercase tracking-wide">
                      Seleccionar empresa
                    </p>
                  </div>

                  <!-- Company List -->
                  <div class="max-h-60 overflow-y-auto py-1">
                    <button
                      v-for="company in availableCompanies"
                      :key="company.id"
                      type="button"
                      :class="[
                        'w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 transition-colors',
                        selectedCompanyId === company.id ? 'bg-indigo-50' : ''
                      ]"
                      @click="selectCompany(company.id)"
                    >
                      <!-- Company Icon -->
                      <div
                        :class="[
                          'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
                          selectedCompanyId === company.id 
                            ? 'bg-gradient-to-br from-indigo-500 to-violet-600' 
                            : 'bg-slate-200'
                        ]"
                      >
                        <span
                          :class="[
                            'text-sm font-semibold',
                            selectedCompanyId === company.id ? 'text-white' : 'text-slate-600'
                          ]"
                        >
                          {{ company.name.charAt(0) }}
                        </span>
                      </div>
                      <!-- Company Info -->
                      <div class="flex-1 min-w-0">
                        <p
                          :class="[
                            'text-sm font-medium truncate',
                            selectedCompanyId === company.id ? 'text-indigo-700' : 'text-slate-700'
                          ]"
                        >
                          {{ company.name }}
                        </p>
                      </div>
                      <!-- Check Icon -->
                      <svg
                        v-if="selectedCompanyId === company.id"
                        class="w-5 h-5 text-indigo-600 flex-shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </button>
                  </div>

                  <!-- Empty State -->
                  <div
                    v-if="availableCompanies.length === 0"
                    class="px-3 py-4 text-center"
                  >
                    <p class="text-sm text-slate-500">No hay empresas disponibles</p>
                  </div>

                  <!-- Multiempresa: administrar y crear -->
                  <div class="border-t border-slate-100 pt-1 mt-1">
                    <NuxtLink
                      to="/admin/companies"
                      class="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      @click="isCompanySelectorOpen = false"
                    >
                      <svg class="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h7" />
                      </svg>
                      Mis empresas
                    </NuxtLink>
                    <NuxtLink
                      to="/admin/companies/create"
                      class="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 transition-colors"
                      @click="isCompanySelectorOpen = false"
                    >
                      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                      </svg>
                      Nueva empresa
                    </NuxtLink>
                  </div>
                </div>
              </Transition>
            </div>

            <!-- Divider -->
            <div class="hidden sm:block w-px h-6 bg-slate-200" />

            <!-- Avatar Dropdown -->
            <Avatar
              :name="authStore.partnerDisplayName"
              :email="authStore.partnerEmail"
              size="md"
              @profile="handleProfile"
              @logout="handleLogout"
            />
          </div>
        </div>
      </header>

      <!-- Page Content -->
      <main class="p-4 sm:p-6 lg:p-8">
        <slot />
      </main>

      <!-- Asistente flotante: diferido, ver isAssistantReady -->
      <LazyManualFloatingAssistant v-if="isAssistantReady" />
      <CommandPalette v-model:open="isCommandPaletteOpen" :groups="menuGroups" />
    </div>
  </div>
</template>
