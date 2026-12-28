<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  createEmptyTimesheetEntryForm,
  type TimesheetEntryFormData
} from '~/components/Timesheet/EntryForm.vue'
import type { ProjectTimesheetRow } from '~/composables/useProjectTimesheet'
import type { Database } from '~/types/database.types'
import { localDateKey } from '~/utils/dates'
import {
  buildWeekGrid,
  formatDayHeader,
  formatLoggedHours,
  formatWeekLabel,
  parseHoursInput,
  shiftWeek,
  weekRange
} from '~/utils/timesheet'

definePageMeta({
  layout: 'admin'
})

type TaskViewRow = Database['public']['Views']['v_project_tasks']['Row']

interface TaskInfo {
  id: string
  projectId: string
  name: string
  projectLabel: string
}

const authStore = useAuthStore()
const { selectedCompanyId, partner, isSelectedCompanyAdmin, partnerDisplayName } = storeToRefs(authStore)

const timesheet = useProjectTimesheet()
const { getTasksByCompany } = useProjectTask()
const { getCompanyMembers } = useMembership()

const today = localDateKey()
const weekStart = ref(weekRange(today).start)
const week = computed(() => weekRange(weekStart.value))
const isCurrentWeek = computed(() => week.value.start === weekRange(today).start)

/** Persona que ve un owner/admin; `null` = yo. */
const selectedPartnerId = ref<string | null>(null)
const memberOptions = ref<{ value: string; label: string }[]>([])
const tasksById = ref<Record<string, TaskInfo>>({})
const taskOptions = ref<{ value: string; label: string }[]>([])

const entries = ref<ProjectTimesheetRow[]>([])
const isLoading = ref(false)
const isSaving = ref(false)
const formError = ref<string | null>(null)
const loadError = ref<string | null>(null)
const editingId = ref<string | null>(null)
const entryForm = ref<TimesheetEntryFormData>(createEmptyTimesheetEntryForm('', today))

const isOwnView = computed(() => !selectedPartnerId.value || selectedPartnerId.value === partner.value?.id)
const viewedPartnerId = computed(() => selectedPartnerId.value || partner.value?.id || '')
const viewedPartnerName = computed(() => {
  if (isOwnView.value) return partnerDisplayName.value || 'Tú'
  return memberOptions.value.find(o => o.value === selectedPartnerId.value)?.label ?? 'Persona'
})

const grid = computed(() => buildWeekGrid(entries.value, week.value.days, taskOptions.value.map(o => o.value)))
const daysWithHours = computed(() => week.value.days.filter(d => (grid.value.dayTotals[d] ?? 0) > 0).length)
const sortedEntries = computed(() =>
  [...entries.value].sort((a, b) => a.work_date === b.work_date ? a.id.localeCompare(b.id) : a.work_date.localeCompare(b.work_date)))

const taskName = (taskId: string): string => tasksById.value[taskId]?.name ?? 'Tarea archivada'
const taskProject = (taskId: string): string => tasksById.value[taskId]?.projectLabel ?? ''

const formatEntryDate = (key: string): string =>
  new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${key}T12:00:00`))

const toTaskInfo = (row: TaskViewRow): TaskInfo | null => {
  if (!row.id || !row.project_id) return null
  const project = [row.project_code, row.project_name].filter(Boolean).join(' · ')
  return {
    id: row.id,
    projectId: row.project_id,
    name: [row.code, row.name].filter(Boolean).join(' · ') || 'Tarea',
    projectLabel: project
  }
}

async function loadLookups() {
  const companyId = selectedCompanyId.value
  tasksById.value = {}
  taskOptions.value = []
  memberOptions.value = []
  if (!companyId) return

  const [tasks, members] = await Promise.all([
    getTasksByCompany(companyId),
    isSelectedCompanyAdmin.value ? getCompanyMembers(companyId, 'team') : Promise.resolve([])
  ])

  const infos = tasks.map(toTaskInfo).filter((t): t is TaskInfo => t !== null)
  tasksById.value = Object.fromEntries(infos.map(t => [t.id, t]))
  // Las canceladas no aceptan horas nuevas, pero conservan su nombre en la cuadrícula.
  const open = tasks.filter(t => t.status !== 'cancelled')
  taskOptions.value = open
    .map(toTaskInfo)
    .filter((t): t is TaskInfo => t !== null)
    .sort((a, b) => a.projectLabel.localeCompare(b.projectLabel, 'es') || a.name.localeCompare(b.name, 'es'))
    .map(t => ({ value: t.id, label: t.projectLabel ? `${t.projectLabel} — ${t.name}` : t.name }))

  memberOptions.value = members
    .filter(m => m.invitation_status === 'accepted' && m.is_active)
    .map(m => ({ value: m.partner_id, label: m.partner_display_name?.trim() || m.partner_name || m.partner_email || 'Sin nombre' }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'))
}

async function loadEntries() {
  const companyId = selectedCompanyId.value
  const partnerId = viewedPartnerId.value
  loadError.value = null
  if (!companyId || !partnerId) {
    entries.value = []
    return
  }
  isLoading.value = true
  try {
    entries.value = await timesheet.getByPartnerRange(companyId, partnerId, week.value.start, week.value.end)
    loadError.value = timesheet.lastError.value
  } finally {
    isLoading.value = false
  }
}

const resetForm = (workDate?: string) => {
  editingId.value = null
  formError.value = null
  const keep = entryForm.value
  entryForm.value = {
    ...createEmptyTimesheetEntryForm(keep.task_id, workDate ?? keep.work_date),
    billable: keep.billable
  }
}

/** Clic en una celda: prepara el formulario con esa tarea y ese día. */
const prefillFromCell = (taskId: string, day: string) => {
  editingId.value = null
  formError.value = null
  entryForm.value = { ...createEmptyTimesheetEntryForm(taskId, day), billable: entryForm.value.billable }
}

const startEdit = (row: ProjectTimesheetRow) => {
  editingId.value = row.id
  formError.value = null
  entryForm.value = {
    task_id: row.task_id,
    work_date: row.work_date,
    hours: String(row.hours),
    description: row.description ?? '',
    billable: row.billable
  }
}

async function handleSubmit() {
  const companyId = selectedCompanyId.value
  const partnerId = viewedPartnerId.value
  formError.value = null
  if (!companyId || !partnerId) return

  const task = tasksById.value[entryForm.value.task_id]
  if (!task) {
    formError.value = 'Elige la tarea en la que trabajaste.'
    return
  }
  const hours = parseHoursInput(entryForm.value.hours)
  if (hours === null) {
    formError.value = 'Escribe horas entre 0 y 24, por ejemplo 1.5 o 1:30.'
    return
  }
  if (!entryForm.value.work_date) {
    formError.value = 'Elige la fecha en que trabajaste.'
    return
  }

  isSaving.value = true
  try {
    const saved = editingId.value
      ? await timesheet.update(editingId.value, companyId, {
          task_id: task.id,
          work_date: entryForm.value.work_date,
          hours,
          description: entryForm.value.description,
          billable: entryForm.value.billable
        })
      : await timesheet.create(companyId, {
          task_id: task.id,
          project_id: task.projectId,
          partner_id: partnerId,
          work_date: entryForm.value.work_date,
          hours,
          description: entryForm.value.description,
          billable: entryForm.value.billable
        })

    if (!saved) {
      formError.value = timesheet.lastError.value ?? 'No se pudieron guardar las horas.'
      return
    }

    // Si la fecha cae en otra semana, se navega a ella para que el registro se vea.
    const savedWeek = weekRange(saved.work_date).start
    resetForm(saved.work_date)
    if (savedWeek !== weekStart.value) {
      weekStart.value = savedWeek
    } else {
      await loadEntries()
    }
  } finally {
    isSaving.value = false
  }
}

async function handleArchive(row: ProjectTimesheetRow) {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  formError.value = null
  const ok = await timesheet.archive(row.id, companyId)
  if (!ok) {
    formError.value = timesheet.lastError.value ?? 'No se pudo quitar el registro.'
    return
  }
  if (editingId.value === row.id) resetForm()
  await loadEntries()
}

const goToWeek = (offset: number) => {
  weekStart.value = offset === 0 ? weekRange(today).start : shiftWeek(weekStart.value, offset)
}

watch(selectedCompanyId, async () => {
  selectedPartnerId.value = null
  resetForm(today)
  await loadLookups()
  await loadEntries()
}, { immediate: true })

watch([weekStart, selectedPartnerId], () => {
  void loadEntries()
})

// El rol de la empresa puede llegar después del primer render: entonces aparece el selector de persona.
watch(isSelectedCompanyAdmin, () => {
  void loadLookups()
})

watch(() => partner.value?.id, (id, previous) => {
  if (id && id !== previous) void loadEntries()
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">
          Mis horas
        </h1>
        <p class="mt-1 text-sm text-slate-500">
          Registra el tiempo que dedicas a cada tarea. Las horas suman a las horas reales de la tarea y del proyecto.
        </p>
      </div>
      <div class="flex gap-3">
        <BtnApp variant="ghost" size="sm" label="Tareas" @click="navigateTo('/admin/tasks')" />
        <BtnApp variant="ghost" size="sm" label="Proyectos" @click="navigateTo('/admin/projects')" />
      </div>
    </div>

    <div
      v-if="!selectedCompanyId"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800"
    >
      Elige una empresa arriba para ver tus horas.
    </div>

    <template v-else>
      <div v-if="loadError" class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800">
        {{ loadError }}
      </div>

      <!-- Controles: semana y persona -->
      <div class="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Semana anterior"
            @click="goToWeek(-1)"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <span class="min-w-48 text-center text-base font-bold text-slate-800">
            {{ formatWeekLabel(week) }}
          </span>
          <button
            type="button"
            class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Semana siguiente"
            @click="goToWeek(1)"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
          </button>
          <button
            v-if="!isCurrentWeek"
            type="button"
            class="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            @click="goToWeek(0)"
          >
            Esta semana
          </button>
        </div>

        <div v-if="isSelectedCompanyAdmin && memberOptions.length > 0" class="w-full sm:w-64">
          <FormSelect
            v-model="selectedPartnerId"
            :options="memberOptions"
            label="Persona"
            placeholder="Yo"
            :searchable="memberOptions.length > 8"
            :clearable="true"
            clear-text="Yo"
          />
        </div>
      </div>

      <!-- Resumen -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total de la semana
          </p>
          <p class="mt-1 text-2xl font-bold text-slate-800 tabular-nums">
            {{ formatLoggedHours(grid.total) }}
          </p>
          <p class="text-xs text-slate-500">
            {{ viewedPartnerName }}
          </p>
        </div>
        <div class="rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
            Facturables
          </p>
          <p class="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">
            {{ formatLoggedHours(grid.billable) }}
          </p>
          <p class="text-xs text-slate-500">
            {{ formatLoggedHours(Math.max(0, grid.total - grid.billable)) }} no facturables
          </p>
        </div>
        <div class="rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
            Días con registro
          </p>
          <p class="mt-1 text-2xl font-bold text-slate-800 tabular-nums">
            {{ daysWithHours }} / 7
          </p>
          <p class="text-xs text-slate-500">
            {{ grid.rows.length }} {{ grid.rows.length === 1 ? 'tarea' : 'tareas' }}
          </p>
        </div>
      </div>

      <!-- Cuadrícula semanal -->
      <div class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg shadow-slate-200/50">
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50">
              <tr>
                <th class="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left text-xs font-medium uppercase text-slate-500 min-w-56">
                  Tarea
                </th>
                <th
                  v-for="day in week.days"
                  :key="day"
                  class="px-3 py-3 text-center text-xs font-medium uppercase min-w-20"
                  :class="day === today ? 'text-indigo-600' : 'text-slate-500'"
                >
                  {{ formatDayHeader(day) }}
                </th>
                <th class="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500">
                  Total
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="isLoading">
                <td colspan="9" class="px-4 py-8 text-center text-slate-500">
                  Cargando…
                </td>
              </tr>
              <tr v-else-if="grid.rows.length === 0">
                <td colspan="9" class="px-4 py-8 text-center text-slate-500">
                  Sin horas registradas esta semana. Usa el formulario de abajo para agregar la primera.
                </td>
              </tr>
              <template v-else>
                <tr v-for="row in grid.rows" :key="row.taskId" class="hover:bg-slate-50/60">
                  <td class="sticky left-0 z-10 bg-white px-4 py-2">
                    <NuxtLink :to="`/admin/tasks/${row.taskId}`" class="block font-medium text-slate-800 hover:text-indigo-600 truncate max-w-64">
                      {{ taskName(row.taskId) }}
                    </NuxtLink>
                    <p class="text-xs text-slate-500 truncate max-w-64">
                      {{ taskProject(row.taskId) }}
                    </p>
                  </td>
                  <td v-for="day in week.days" :key="day" class="px-1 py-1 text-center">
                    <button
                      type="button"
                      class="w-full rounded-lg px-2 py-1.5 tabular-nums transition-colors hover:bg-indigo-50"
                      :class="(row.hoursByDay[day] ?? 0) > 0 ? 'font-semibold text-slate-800' : 'text-slate-300'"
                      :title="`Agregar horas el ${formatEntryDate(day)}`"
                      @click="prefillFromCell(row.taskId, day)"
                    >
                      {{ (row.hoursByDay[day] ?? 0) > 0 ? formatLoggedHours(row.hoursByDay[day]) : '·' }}
                    </button>
                  </td>
                  <td class="px-4 py-2 text-right font-semibold text-slate-800 tabular-nums">
                    {{ formatLoggedHours(row.total) }}
                  </td>
                </tr>
              </template>
            </tbody>
            <tfoot v-if="grid.rows.length > 0" class="bg-slate-50">
              <tr>
                <td class="sticky left-0 z-10 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase text-slate-500">
                  Total por día
                </td>
                <td v-for="day in week.days" :key="day" class="px-3 py-2 text-center font-semibold text-slate-700 tabular-nums">
                  {{ (grid.dayTotals[day] ?? 0) > 0 ? formatLoggedHours(grid.dayTotals[day]) : '—' }}
                </td>
                <td class="px-4 py-2 text-right font-bold text-slate-800 tabular-nums">
                  {{ formatLoggedHours(grid.total) }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <!-- Registro rápido -->
      <div class="rounded-2xl border border-slate-100 bg-white p-6 shadow-lg shadow-slate-200/50">
        <h2 class="text-lg font-semibold text-slate-800">
          {{ editingId ? 'Editar registro' : 'Registrar horas' }}
        </h2>
        <p class="mb-4 mt-1 text-sm text-slate-500">
          <template v-if="!isOwnView">
            Las horas quedan a nombre de <span class="font-medium text-slate-700">{{ viewedPartnerName }}</span>.
          </template>
          <template v-else>
            Toca una celda de la cuadrícula para llenar la tarea y el día.
          </template>
        </p>
        <p v-if="taskOptions.length === 0" class="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
          No hay tareas abiertas. Crea una en
          <NuxtLink to="/admin/projects" class="font-medium text-indigo-600 hover:text-indigo-700">Proyectos</NuxtLink>
          para empezar a registrar horas.
        </p>
        <TimesheetEntryForm
          v-else
          v-model="entryForm"
          :task-options="taskOptions"
          :submitting="isSaving"
          :submit-label="editingId ? 'Guardar cambios' : 'Registrar horas'"
          :cancellable="editingId !== null"
          :error="formError"
          @submit="handleSubmit"
          @cancel="resetForm()"
        />
      </div>

      <!-- Registros de la semana -->
      <div v-if="sortedEntries.length > 0" class="rounded-2xl border border-slate-100 bg-white shadow-lg shadow-slate-200/50">
        <div class="border-b border-slate-100 px-6 py-4">
          <h2 class="text-sm font-semibold text-slate-700">
            Registros de la semana
          </h2>
        </div>
        <ul class="divide-y divide-slate-100">
          <li
            v-for="row in sortedEntries"
            :key="row.id"
            class="flex flex-wrap items-center gap-3 px-6 py-3"
            :class="editingId === row.id ? 'bg-indigo-50/60' : ''"
          >
            <div class="w-28 shrink-0 text-sm capitalize text-slate-600">
              {{ formatEntryDate(row.work_date) }}
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-slate-800">
                {{ taskName(row.task_id) }}
              </p>
              <p class="truncate text-xs text-slate-500">
                {{ row.description || 'Sin descripción' }}
              </p>
            </div>
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              :class="row.billable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'"
            >
              {{ row.billable ? 'Facturable' : 'No facturable' }}
            </span>
            <span class="w-16 text-right text-sm font-semibold tabular-nums text-slate-800">
              {{ formatLoggedHours(row.hours) }}
            </span>
            <div class="flex gap-1">
              <button
                type="button"
                class="rounded-lg p-1.5 text-slate-400 hover:text-indigo-600"
                title="Editar"
                aria-label="Editar registro de horas"
                @click="startEdit(row)"
              >
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                type="button"
                class="rounded-lg p-1.5 text-slate-400 hover:text-amber-600"
                title="Quitar registro"
                aria-label="Quitar registro de horas"
                @click="handleArchive(row)"
              >
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8" />
                </svg>
              </button>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
