<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import {
  createEmptyProjectTaskForm,
  type ProjectTaskFormData
} from '~/components/ProjectTask/Form.vue'
import {
  createEmptyTimesheetEntryForm,
  type TimesheetEntryFormData
} from '~/components/Timesheet/EntryForm.vue'
import type { ProjectTimesheetRow } from '~/composables/useProjectTimesheet'
import type { Database } from '~/types/database.types'
import { localDateKey } from '~/utils/dates'
import { formatLoggedHours, parseHoursInput, sumBillableHours, sumHours } from '~/utils/timesheet'

definePageMeta({
  layout: 'admin'
})

type TaskViewRow = Database['public']['Views']['v_project_tasks']['Row']
type ProjectTaskStatus = Database['public']['Enums']['project_task_status']

const route = useRoute()
const router = useRouter()

const authStore = useAuthStore()
const { selectedCompanyId, partner, isSelectedCompanyAdmin, partnerDisplayName } = storeToRefs(authStore)

const { getTaskViewById, updateTask, archiveTask } = useProjectTask()
const { getPartnersByCompany } = usePartner()
const timesheet = useProjectTimesheet()

const taskId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? raw[0] : raw
})

const taskView = ref<TaskViewRow | null>(null)
const taskForm = ref<ProjectTaskFormData>(createEmptyProjectTaskForm())
const initialForm = ref<ProjectTaskFormData>(createEmptyProjectTaskForm())

const isEditing = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)
const partnerOptions = ref<{ value: string; label: string }[]>([])

// ─── Horas registradas (TRY-46) ─────────────────────────────────────────────
const timesheetEntries = ref<ProjectTimesheetRow[]>([])
const timesheetForm = ref<TimesheetEntryFormData>(createEmptyTimesheetEntryForm())
const timesheetError = ref<string | null>(null)
const isSavingTimesheet = ref(false)
const partnerNames = ref<Record<string, string>>({})

/** Con registros, las horas reales las calcula la base: no se capturan a mano. */
const actualHoursFromTimesheets = computed(() => timesheetEntries.value.length > 0)
const loggedHours = computed(() => sumHours(timesheetEntries.value))
const billableHours = computed(() => sumBillableHours(timesheetEntries.value))

const entryPartnerName = (partnerId: string): string => {
  if (partnerId === partner.value?.id) return partnerDisplayName.value || 'Tú'
  return partnerNames.value[partnerId] ?? 'Otra persona'
}

const canArchiveEntry = (row: ProjectTimesheetRow): boolean =>
  isSelectedCompanyAdmin.value || row.partner_id === partner.value?.id

const formatEntryDate = (key: string): string =>
  new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${key}T12:00:00`))

const taskStatusLabels: Record<ProjectTaskStatus, string> = {
  pending: 'Inicio',
  in_progress: 'En proceso',
  completed: 'Terminado',
  cancelled: 'Cancelado'
}

const taskStatusVariants: Record<
  ProjectTaskStatus,
  'secondary' | 'primary' | 'success' | 'danger'
> = {
  pending: 'secondary',
  in_progress: 'primary',
  completed: 'success',
  cancelled: 'danger'
}

function mapTaskViewToForm(row: TaskViewRow): ProjectTaskFormData {
  return {
    code: row.code ?? '',
    name: row.name ?? '',
    description: row.description ?? '',
    status: row.status ?? 'pending',
    priority: row.priority ?? 'medium',
    responsible_partner_id: row.responsible_partner_id ?? null,
    responsible_name:
      row.responsible_display_name?.trim() || row.responsible_name?.trim() || '',
    start_date: row.start_date ?? '',
    due_date: row.due_date ?? '',
    estimated_hours: row.estimated_hours ?? 0,
    actual_hours: row.actual_hours ?? 0,
    estimated_cost: row.estimated_cost ?? 0,
    actual_cost: row.actual_cost ?? 0,
    progress: row.progress ?? 0,
    order_index: row.order_index ?? 10,
    notes: row.notes ?? ''
  }
}

const formatDateIso = (s: string | null | undefined): string => {
  if (!s) return '—'
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(s))
}

const metadata = computed(() => {
  const v = taskView.value
  return {
    createdBy: v?.created_by ?? '—',
    createdAt: v?.created_at ?? '',
    updatedBy: v?.updated_by ?? '—',
    updatedAt: v?.updated_at ?? ''
  }
})

const pageSubtitle = computed(() => {
  const code = taskForm.value.code?.trim()
  const pn = taskView.value?.project_name?.trim()
  const pc = taskView.value?.project_code?.trim()
  const projectPart = [pc, pn].filter(Boolean).join(' · ')
  if (code && projectPart) return `${code} · ${projectPart}`
  if (code) return code
  return projectPart || undefined
})

const menuOptions = computed<MenuOption[]>(() => {
  const pid = taskView.value?.project_id
  const items: MenuOption[] = []
  if (pid) {
    items.push({
      id: 'open-project',
      label: 'Ir al proyecto',
      icon: 'M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z',
      action: () => router.push(`/admin/projects/${pid}`),
      variant: 'default'
    })
  }
  items.push({
    id: 'archive',
    label: 'Archivar tarea',
    icon: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8',
    divider: true,
    action: () => void handleArchive(),
    variant: 'warning'
  })
  return items
})

async function loadPartnerOptions() {
  const companyId = selectedCompanyId.value
  partnerOptions.value = []
  if (!companyId) return

  const partners = await getPartnersByCompany(companyId)
  partnerOptions.value = partners.map((p) => ({
    value: p.id,
    label: (p.display_name?.trim() || p.name)?.trim() || p.id
  }))
  partnerNames.value = Object.fromEntries(partnerOptions.value.map(o => [o.value, o.label]))
}

async function loadTimesheets() {
  const id = taskId.value
  const companyId = selectedCompanyId.value
  timesheetEntries.value = []
  if (!id || !companyId) return
  timesheetEntries.value = await timesheet.getByTask(id, companyId)
}

/** Recarga la tarea sin pisar el formulario si el usuario lo está editando. */
async function refreshTaskView() {
  const id = taskId.value
  const companyId = selectedCompanyId.value
  if (!id || !companyId) return
  const refreshed = await getTaskViewById(id, companyId)
  if (!refreshed) return
  taskView.value = refreshed
  if (!isEditing.value) {
    const mapped = mapTaskViewToForm(refreshed)
    taskForm.value = mapped
    initialForm.value = { ...mapped }
  }
}

async function handleLogHours() {
  const companyId = selectedCompanyId.value
  const view = taskView.value
  const partnerId = partner.value?.id
  timesheetError.value = null
  if (!companyId || !view?.id || !view.project_id) return
  if (!partnerId) {
    timesheetError.value = 'No encontramos tu contacto. Vuelve a iniciar sesión.'
    return
  }

  const hours = parseHoursInput(timesheetForm.value.hours)
  if (hours === null) {
    timesheetError.value = 'Escribe horas entre 0 y 24, por ejemplo 1.5 o 1:30.'
    return
  }
  if (!timesheetForm.value.work_date) {
    timesheetError.value = 'Elige la fecha en que trabajaste.'
    return
  }

  isSavingTimesheet.value = true
  try {
    const created = await timesheet.create(companyId, {
      task_id: view.id,
      project_id: view.project_id,
      partner_id: partnerId,
      work_date: timesheetForm.value.work_date,
      hours,
      description: timesheetForm.value.description,
      billable: timesheetForm.value.billable
    })
    if (!created) {
      timesheetError.value = timesheet.lastError.value ?? 'No se pudieron registrar las horas.'
      return
    }
    timesheetForm.value = {
      ...createEmptyTimesheetEntryForm(view.id, timesheetForm.value.work_date),
      billable: timesheetForm.value.billable
    }
    await Promise.all([loadTimesheets(), refreshTaskView()])
  } finally {
    isSavingTimesheet.value = false
  }
}

async function handleArchiveEntry(row: ProjectTimesheetRow) {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  timesheetError.value = null
  const ok = await timesheet.archive(row.id, companyId)
  if (!ok) {
    timesheetError.value = timesheet.lastError.value ?? 'No se pudo quitar el registro.'
    return
  }
  await Promise.all([loadTimesheets(), refreshTaskView()])
}

async function loadTask() {
  const id = taskId.value
  const companyId = selectedCompanyId.value
  errorMessage.value = null
  taskView.value = null

  if (!companyId) {
    errorMessage.value = 'Selecciona una empresa para ver esta tarea.'
    return
  }
  if (!id) {
    errorMessage.value = 'Identificador de tarea no válido.'
    return
  }

  isLoading.value = true
  try {
    const row = await getTaskViewById(id, companyId)
    if (!row) {
      errorMessage.value = 'No se encontró la tarea o no tienes acceso.'
      return
    }
    taskView.value = row
    const mapped = mapTaskViewToForm(row)
    taskForm.value = mapped
    initialForm.value = { ...mapped }
  } finally {
    isLoading.value = false
  }
}

const handleBack = () => {
  router.push('/admin/tasks')
}

const handleEdit = () => {
  errorMessage.value = null
  isEditing.value = true
}

const handleCancel = () => {
  taskForm.value = { ...initialForm.value }
  isEditing.value = false
  errorMessage.value = null
}

const handleSave = async () => {
  const id = taskId.value
  const companyId = selectedCompanyId.value
  if (!id || !companyId || !taskView.value) return

  const name = taskForm.value.name.trim()
  if (!name) {
    errorMessage.value = 'El nombre de la tarea es obligatorio.'
    return
  }

  isLoading.value = true
  errorMessage.value = null

  try {
    const eh = Number(taskForm.value.estimated_hours)
    const ah = Number(taskForm.value.actual_hours)
    const ec = Number(taskForm.value.estimated_cost)
    const ac = Number(taskForm.value.actual_cost)
    const prog = Number(taskForm.value.progress)
    const ord = Number(taskForm.value.order_index)

    const updated = await updateTask(id, companyId, {
      ...(actualHoursFromTimesheets.value ? {} : { actual_hours: Number.isFinite(ah) ? ah : 0 }),
      name,
      description: taskForm.value.description.trim() || null,
      status: taskForm.value.status,
      priority: taskForm.value.priority,
      responsible_partner_id: taskForm.value.responsible_partner_id,
      start_date: taskForm.value.start_date || null,
      due_date: taskForm.value.due_date || null,
      estimated_hours: Number.isFinite(eh) ? eh : 0,
      estimated_cost: Number.isFinite(ec) ? ec : 0,
      actual_cost: Number.isFinite(ac) ? ac : 0,
      progress: Number.isFinite(prog) ? Math.min(100, Math.max(0, Math.round(prog))) : 0,
      order_index: Number.isFinite(ord) ? Math.round(ord) : 10,
      notes: taskForm.value.notes.trim() || null
    })

    if (!updated) {
      errorMessage.value = 'No se pudo guardar la tarea.'
      return
    }

    const refreshed = await getTaskViewById(id, companyId)
    if (refreshed) {
      taskView.value = refreshed
      const mapped = mapTaskViewToForm(refreshed)
      taskForm.value = mapped
      initialForm.value = { ...mapped }
    }
    isEditing.value = false
  } finally {
    isLoading.value = false
  }
}

const handleArchive = async () => {
  const id = taskId.value
  if (!id) return

  isLoading.value = true
  errorMessage.value = null
  try {
    const ok = await archiveTask(id)
    if (!ok) {
      errorMessage.value = 'No se pudo archivar la tarea.'
      return
    }
    router.push('/admin/tasks')
  } finally {
    isLoading.value = false
  }
}

watch(selectedCompanyId, () => {
  void loadPartnerOptions()
}, { immediate: true })

watch([taskId, selectedCompanyId], () => {
  isEditing.value = false
  timesheetError.value = null
  timesheetForm.value = createEmptyTimesheetEntryForm(taskId.value ?? '', localDateKey())
  void loadTask()
  void loadTimesheets()
}, { immediate: true })
</script>

<template>
  <div>
    <div
      v-if="!selectedCompanyId"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-amber-900 shadow-sm"
    >
      <p class="font-semibold">
        Sin empresa seleccionada
      </p>
      <p class="mt-1 text-sm text-amber-800/90">
        Elige una empresa arriba para ver el detalle de la tarea.
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl border border-amber-200 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100/50"
        @click="handleBack"
      >
        Volver al tablero de tareas
      </button>
    </div>

    <template v-else>
      <div
        v-if="errorMessage && !taskView"
        class="mb-4 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
      >
        <p>{{ errorMessage }}</p>
        <button
          type="button"
          class="mt-4 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100/50"
          @click="handleBack"
        >
          Volver al tablero de tareas
        </button>
      </div>

      <CardSheet
        v-if="taskView"
        :title="taskForm.name || 'Tarea'"
        :subtitle="pageSubtitle"
        :show-back-button="true"
        :show-options-button="menuOptions.length > 0 && !isEditing"
        :show-edit-button="!isEditing"
        :show-footer="true"
        :is-editing="isEditing"
        :is-loading="isLoading"
        :created-by="metadata.createdBy"
        :created-at="formatDateIso(metadata.createdAt)"
        :updated-by="metadata.updatedBy"
        :updated-at="formatDateIso(metadata.updatedAt)"
        :menu-options="menuOptions"
        variant="elevated"
        padding="lg"
        @back="handleBack"
        @edit="handleEdit"
        @save="handleSave"
        @cancel="handleCancel"
      >
        <template #status>
          <div class="flex flex-wrap items-center gap-2">
            <BadgeApp
              :label="taskStatusLabels[taskForm.status]"
              :variant="taskStatusVariants[taskForm.status]"
            />
            <BadgeApp
              v-if="taskView?.is_overdue === true && taskForm.status !== 'completed' && taskForm.status !== 'cancelled'"
              label="Atrasada"
              variant="danger"
            />
          </div>
        </template>

        <div
          v-if="errorMessage && taskView"
          class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
        >
          {{ errorMessage }}
        </div>

        <NuxtLink
          v-if="taskView.project_id"
          :to="`/admin/projects/${taskView.project_id}`"
          class="mb-6 flex items-center gap-2 rounded-xl border border-slate-200 bg-gradient-to-r from-white to-indigo-50/40 px-4 py-3 text-sm font-medium text-indigo-800 shadow-sm hover:border-indigo-200 hover:shadow-md transition-all"
        >
          <svg class="h-5 w-5 shrink-0 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
          </svg>
          <span class="truncate">Abrir proyecto: {{ taskView.project_name ?? taskView.project_code ?? 'Sin nombre' }}</span>
        </NuxtLink>

        <ProjectTaskForm
          v-model="taskForm"
          :readonly="!isEditing"
          :partner-options="partnerOptions"
          :actual-hours-locked="actualHoursFromTimesheets"
        />
      </CardSheet>

      <!-- HORAS REGISTRADAS (TRY-46) -->
      <section
        v-if="taskView"
        class="mt-6 rounded-2xl border border-slate-100 bg-white p-6 shadow-lg shadow-slate-200/50"
      >
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 class="flex items-center gap-2 text-lg font-semibold text-slate-800">
              <svg class="h-5 w-5 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Horas registradas
            </h2>
            <p class="mt-1 text-sm text-slate-500">
              Cada registro suma a las horas reales de la tarea.
              <NuxtLink to="/admin/timesheets" class="font-medium text-indigo-600 hover:text-indigo-700">Ver mi semana</NuxtLink>
            </p>
          </div>
        </div>

        <div class="mt-4">
          <TimesheetHoursBar
            :logged="taskView.actual_hours ?? 0"
            :estimated="taskView.estimated_hours ?? 0"
          />
        </div>

        <div class="mt-6 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <TimesheetEntryForm
            v-model="timesheetForm"
            :submitting="isSavingTimesheet"
            :error="timesheetError"
            @submit="handleLogHours"
          />
        </div>

        <div class="mt-6">
          <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 class="text-sm font-semibold text-slate-700">
              {{ isSelectedCompanyAdmin ? 'Registros del equipo' : 'Tus registros' }}
            </h3>
            <p v-if="timesheetEntries.length > 0" class="text-xs text-slate-500 tabular-nums">
              {{ formatLoggedHours(loggedHours) }} · {{ formatLoggedHours(billableHours) }} facturables
            </p>
          </div>

          <p v-if="timesheetEntries.length === 0" class="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
            Aún no hay horas registradas{{ isSelectedCompanyAdmin ? '' : ' por ti' }} en esta tarea.
          </p>

          <ul v-else class="divide-y divide-slate-100 rounded-xl border border-slate-200">
            <li
              v-for="row in timesheetEntries"
              :key="row.id"
              class="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <div class="w-28 shrink-0 text-sm text-slate-600 capitalize">
                {{ formatEntryDate(row.work_date) }}
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm text-slate-800">
                  {{ row.description || 'Sin descripción' }}
                </p>
                <p class="text-xs text-slate-500">
                  {{ entryPartnerName(row.partner_id) }}
                </p>
              </div>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :class="row.billable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'"
              >
                {{ row.billable ? 'Facturable' : 'No facturable' }}
              </span>
              <span class="w-16 text-right text-sm font-semibold text-slate-800 tabular-nums">
                {{ formatLoggedHours(row.hours) }}
              </span>
              <button
                v-if="canArchiveEntry(row)"
                type="button"
                class="rounded-lg p-1.5 text-slate-400 hover:text-amber-600"
                title="Quitar registro"
                aria-label="Quitar registro de horas"
                @click="handleArchiveEntry(row)"
              >
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8" />
                </svg>
              </button>
            </li>
          </ul>
        </div>
      </section>
    </template>
  </div>
</template>
