<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  createEmptyProjectForm,
  type ProjectFormData
} from '~/components/Project/Form.vue'
import type { Tables, TablesInsert } from '~/types/database.types'
import {
  buildTemplateTasks,
  templateAnchorDate,
  templateEndDate,
  type TemplateSourceProject
} from '~/utils/projectTemplate'

definePageMeta({
  layout: 'admin'
})

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const { selectedCompanyId } = storeToRefs(authStore)

const {
  createProject,
  archiveProject,
  getProjectById,
  getProjectsByCompany
} = useProject()
const { getTasksForTemplate, createTasks } = useProjectTask()
const { getProjectTypesByCompany } = useProjectType()
const { getPartnersByCompany } = usePartner()

const formData = ref<ProjectFormData>(createEmptyProjectForm())
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const partnerOptions = ref<{ value: string; label: string }[]>([])
const typeOptions = ref<{ value: string; label: string }[]>([])

// Crear a partir de otro proyecto: /admin/projects/create?from=<id>
const templateId = computed(() => {
  const v = route.query.from
  return typeof v === 'string' && v ? v : null
})
const templateOptions = ref<{ value: string; label: string }[]>([])
const templateProject = ref<(TemplateSourceProject & { name: string }) | null>(null)
const templateTasks = ref<Tables<'project_task'>[]>([])
const keepResponsibles = ref(true)
const isLoadingTemplate = ref(false)

const templateSelectModel = computed({
  get: () => templateId.value ?? '',
  set: (v: string) => {
    void router.replace({ query: v ? { from: v } : {} })
  }
})

const anchorDate = computed(() =>
  templateProject.value ? templateAnchorDate(templateProject.value, templateTasks.value) : null
)

const newTasks = computed(() =>
  buildTemplateTasks(templateTasks.value, {
    anchorDate: anchorDate.value,
    newStartDate: formData.value.start_date,
    keepResponsibles: keepResponsibles.value,
    availablePartnerIds: new Set(partnerOptions.value.map(p => p.value))
  })
)

const formatDateKey = (key: string | null): string => {
  if (!key) return 'Sin fecha'
  // Con hora local: `new Date('2026-12-24')` se lee en UTC y en México muestra el 23
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(new Date(`${key}T00:00:00`))
}

const responsibleLabel = (partnerId: string | null): string => {
  const id = partnerId ?? formData.value.responsible_partner_id
  return partnerOptions.value.find(p => p.value === id)?.label ?? 'Responsable del proyecto'
}

const loadOptions = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) return

  const [partners, types, projects] = await Promise.all([
    getPartnersByCompany(companyId, { active: true }),
    getProjectTypesByCompany(companyId),
    getProjectsByCompany(companyId)
  ])
  if (companyId !== selectedCompanyId.value) return

  templateOptions.value = projects.flatMap(p =>
    p.id ? [{ value: p.id, label: [p.code, p.name].filter(Boolean).join(' — ') }] : []
  )

  partnerOptions.value = partners.map(p => ({
    value: p.id,
    label: (p.display_name?.trim() || p.name)?.trim() || p.id
  }))

  typeOptions.value = types.map(t => ({
    value: t.id,
    label: t.name
  }))
}

const loadTemplate = async () => {
  const sourceId = templateId.value
  const companyId = selectedCompanyId.value
  const hadTemplate = templateProject.value !== null
  // Lo que la persona ya escribió antes de elegir la plantilla se respeta
  const typedName = hadTemplate ? '' : formData.value.name.trim()
  errorMessage.value = null
  templateProject.value = null
  templateTasks.value = []

  if (!sourceId || !companyId) {
    // Al quitar la plantilla no deben quedar en el formulario los datos copiados
    if (hadTemplate) formData.value = createEmptyProjectForm()
    isLoadingTemplate.value = false
    return
  }

  isLoadingTemplate.value = true
  try {
    const [project, tasks] = await Promise.all([
      getProjectById(sourceId, companyId),
      getTasksForTemplate(sourceId, companyId)
    ])
    // Mientras cargaba se eligió otra plantilla u otra empresa
    if (sourceId !== templateId.value || companyId !== selectedCompanyId.value) return

    if (!project || !tasks) {
      errorMessage.value = 'No se pudo cargar el proyecto que quieres usar como plantilla. Intenta de nuevo o elige otro.'
      return
    }

    templateTasks.value = tasks
    templateProject.value = project

    const form = { ...createEmptyProjectForm(), start_date: formData.value.start_date }
    const responsible = partnerOptions.value.find(p => p.value === project.responsible_partner_id)
    const type = typeOptions.value.find(t => t.value === project.project_type_id)
    formData.value = {
      ...form,
      name: typedName || `${project.name.slice(0, 247)} (copia)`,
      description: project.description ?? '',
      project_type_id: type?.value ?? null,
      responsible_partner_id: responsible?.value ?? null,
      responsible_name: responsible?.label ?? '',
      priority: project.priority,
      end_date_estimated: templateEndDate(project, anchorDate.value, form.start_date) ?? '',
      budget_estimated: project.budget_estimated ?? 0,
      color: project.color ?? form.color
    }
  } finally {
    if (sourceId === templateId.value) isLoadingTemplate.value = false
  }
}

watch(selectedCompanyId, async () => {
  await loadOptions()
  await loadTemplate()
}, { immediate: true })

watch(templateId, () => {
  void loadTemplate()
})

// Al mover el inicio, el fin estimado conserva la duración, salvo que ya lo hayan cambiado a mano
watch(() => formData.value.start_date, (start, previousStart) => {
  const project = templateProject.value
  if (!project) return
  const previousEnd = templateEndDate(project, anchorDate.value, previousStart) ?? ''
  if (formData.value.end_date_estimated !== previousEnd) return
  formData.value.end_date_estimated = templateEndDate(project, anchorDate.value, start) ?? ''
})

const mapFormToInsert = (
  value: ProjectFormData
): Omit<TablesInsert<'project'>, 'company_id'> => {
  const budget = Number(value.budget_estimated)
  return {
    name: value.name.trim(),
    description: value.description.trim() || null,
    project_type_id: value.project_type_id,
    responsible_partner_id: value.responsible_partner_id ?? '',
    status: value.status,
    priority: value.priority,
    start_date: value.start_date || null,
    end_date_estimated: value.end_date_estimated || null,
    budget_estimated: Number.isFinite(budget) ? budget : 0,
    color: value.color.trim() || '#6366F1',
    notes: value.notes.trim() || null
  }
}

const handleBack = () => {
  router.push('/admin/projects')
}

const handleSave = async () => {
  errorMessage.value = null

  const companyId = selectedCompanyId.value
  if (!companyId) {
    errorMessage.value = 'Selecciona una empresa para crear un proyecto.'
    return
  }
  if (!formData.value.name.trim()) {
    errorMessage.value = 'El nombre del proyecto es obligatorio.'
    return
  }
  if (!formData.value.responsible_partner_id) {
    errorMessage.value = 'Asigna un responsable al proyecto.'
    return
  }
  if (templateId.value && !templateProject.value) {
    errorMessage.value = 'La plantilla no se cargó. Elige otro proyecto o quita la plantilla para continuar.'
    return
  }

  isSaving.value = true
  try {
    const project = await createProject(companyId, mapFormToInsert(formData.value))
    if (!project) {
      errorMessage.value = 'No se pudo crear el proyecto. Verifica tus permisos.'
      return
    }
    if (!await createTasks(companyId, project.id, newTasks.value)) {
      const archived = await archiveProject(project.id)
      errorMessage.value = archived
        ? 'No se pudieron copiar las tareas, así que el proyecto no se creó. Intenta de nuevo.'
        : `No se pudieron copiar las tareas. El proyecto ${project.code ?? project.name} quedó creado sin tareas: archívalo antes de intentar de nuevo.`
      return
    }
    router.push(`/admin/projects/${project.id}`)
  } finally {
    isSaving.value = false
  }
}

const handleCancel = () => {
  router.push('/admin/projects')
}
</script>

<template>
  <CardSheet
    title="Nuevo Proyecto"
    subtitle="Registra la información general y asigna un responsable"
    :is-editing="true"
    :show-edit-button="false"
    :show-options-button="false"
    :show-footer="false"
    :is-loading="isSaving || isLoadingTemplate"
    @back="handleBack"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <div
      v-if="!selectedCompanyId"
      class="mb-6 rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-amber-900"
    >
      <p class="font-semibold">
        Sin empresa seleccionada
      </p>
      <p class="mt-1 text-sm text-amber-800/90">
        Elige una empresa en el panel superior para registrar nuevos proyectos.
      </p>
    </div>

    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
    >
      {{ errorMessage }}
    </div>

    <div
      v-if="templateOptions.length > 0 || templateId"
      class="mb-6 rounded-2xl border border-indigo-100 bg-indigo-50/60 px-6 py-4"
    >
      <FormSelect
        id="project-template"
        v-model="templateSelectModel"
        label="Partir de un proyecto existente (opcional)"
        :options="[{ value: '', label: 'Empezar desde cero' }, ...templateOptions]"
        placeholder="Elige un proyecto…"
        size="md"
      />

      <div v-if="templateProject" class="mt-4 space-y-3 text-indigo-900">
        <p class="text-sm">
          Se copian los datos generales y las tareas, todas sin iniciar. No se copian el avance, las horas ni los costos
          reales, las notas, las órdenes ni el enlace público.
        </p>

        <p v-if="newTasks.length === 0" class="text-sm font-medium">
          «{{ templateProject.name }}» no tiene tareas para copiar.
        </p>

        <template v-else>
          <label class="flex cursor-pointer items-center gap-2 text-sm">
            <input
              v-model="keepResponsibles"
              type="checkbox"
              class="h-4 w-4 rounded border-slate-300 accent-indigo-600"
            >
            Conservar el responsable de cada tarea
          </label>

          <details class="rounded-xl border border-indigo-100 bg-white px-4 py-3">
            <summary class="cursor-pointer text-sm font-semibold">
              {{ newTasks.length }} {{ newTasks.length === 1 ? 'tarea' : 'tareas' }} por crear
            </summary>
            <ul class="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">
              <li
                v-for="(task, index) in newTasks"
                :key="index"
                class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
              >
                <span class="font-medium text-slate-800">{{ task.name }}</span>
                <span class="text-slate-500">
                  {{ responsibleLabel(task.responsible_partner_id) }} · Vence: {{ formatDateKey(task.due_date) }}
                </span>
              </li>
            </ul>
          </details>

          <p class="text-xs text-indigo-800/80">
            Las fechas se recorren según la nueva fecha de inicio, en días naturales. Las tareas canceladas no se copian.
          </p>
        </template>
      </div>
    </div>

    <ProjectForm
      v-model="formData"
      :partner-options="partnerOptions"
      :type-options="typeOptions"
    />
  </CardSheet>
</template>
