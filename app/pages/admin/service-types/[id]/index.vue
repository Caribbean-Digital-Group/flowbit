<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import type { ServiceTypeRow } from '~/types/service.types'
import {
  createEmptyServiceTypeForm,
  mapFormToServiceType,
  mapServiceTypeToForm,
  validateServiceTypeForm,
  type ServiceTypeFormData
} from '~/components/ServiceType/Form.vue'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getById, update, setActive } = useServiceType()
const { getServiceProducts } = useServiceRateOptions()

const typeId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? raw[0] : raw
})

const row = ref<ServiceTypeRow | null>(null)
const rateOptions = ref<{ value: string; label: string }[]>([])
const isEditing = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)
const formData = ref<ServiceTypeFormData>(createEmptyServiceTypeForm())
let snapshot: ServiceTypeFormData = createEmptyServiceTypeForm()

const isArchived = computed(() => row.value?.active === false)

const menuOptions = computed<MenuOption[]>(() => {
  if (!isSelectedCompanyAdmin.value) return []
  return [
    isArchived.value
      ? {
          id: 'restore',
          label: 'Restaurar',
          icon: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
          action: () => void handleToggleArchive()
        }
      : {
          id: 'archive',
          label: 'Archivar',
          icon: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4',
          action: () => void handleToggleArchive(),
          variant: 'danger' as const
        }
  ]
})

const load = async () => {
  const id = typeId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const [found, products] = await Promise.all([getById(id, cid), getServiceProducts(cid)])
    rateOptions.value = products.filter(p => p.is_rate)
    if (!found) { errorMessage.value = 'Tipo de servicio no encontrado.'; row.value = null; return }
    row.value = found
    const mapped = mapServiceTypeToForm(found)
    formData.value = mapped
    snapshot = { ...mapped }
  } finally {
    isLoading.value = false
  }
}

watch([typeId, selectedCompanyId], () => { isEditing.value = false; void load() }, { immediate: true })

const handleBack = () => router.push('/admin/service-types')

const handleEdit = () => {
  if (!isSelectedCompanyAdmin.value) {
    errorMessage.value = 'Solo owner o admin pueden editar los tipos de servicio.'
    return
  }
  errorMessage.value = null
  isEditing.value = true
}

const handleCancel = () => { formData.value = { ...snapshot }; isEditing.value = false }

const handleSave = async () => {
  const id = typeId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  const problem = validateServiceTypeForm(formData.value)
  if (problem) { errorMessage.value = problem; return }

  errorMessage.value = null
  isLoading.value = true
  try {
    const result = await update(id, cid, mapFormToServiceType(formData.value))
    if (!result) { errorMessage.value = 'No se pudo guardar. Revisa que el nombre no esté repetido.'; return }
    row.value = result
    snapshot = { ...formData.value }
    isEditing.value = false
  } finally {
    isLoading.value = false
  }
}

const handleToggleArchive = async () => {
  const id = typeId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  try {
    const ok = await setActive(id, cid, isArchived.value)
    if (!ok) { errorMessage.value = 'No se pudo cambiar el estado del tipo.'; return }
    await load()
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <CardSheet
    :title="formData.name || 'Tipo de servicio'"
    :is-editing="isEditing"
    :is-loading="isLoading"
    :show-edit-button="isSelectedCompanyAdmin"
    :menu-options="menuOptions"
    @back="handleBack"
    @edit="handleEdit"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <template #status>
      <BadgeApp v-if="isArchived" label="Archivado" variant="warning" />
      <BadgeApp v-else label="Activo" variant="success" />
    </template>

    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </div>

    <ServiceTypeForm v-model="formData" :readonly="!isEditing" :rate-options="rateOptions" />
  </CardSheet>
</template>
