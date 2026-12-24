<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import type { PricelistRow } from '~/composables/usePricelist'
import {
  createEmptyPricelistForm,
  mapFormToPricelist,
  mapPricelistToForm,
  validatePricelistForm,
  type PricelistFormData
} from '~/components/Pricelist/Form.vue'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getById, update, archive, restore } = usePricelist()

const pricelistId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? raw[0] : raw
})

const row = ref<PricelistRow | null>(null)
const isEditing = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)
const formData = ref<PricelistFormData>(createEmptyPricelistForm())
let snapshot: PricelistFormData = createEmptyPricelistForm()

const isArchived = computed(() => row.value?.is_active === false)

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
  const id = pricelistId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const found = await getById(id, cid)
    if (!found) { errorMessage.value = 'Lista de precios no encontrada.'; row.value = null; return }
    row.value = found
    const mapped = mapPricelistToForm(found)
    formData.value = mapped
    snapshot = { ...mapped }
  } finally {
    isLoading.value = false
  }
}

watch([pricelistId, selectedCompanyId], () => { isEditing.value = false; void load() }, { immediate: true })

const handleBack = () => router.push('/admin/pricelists')

const handleEdit = () => {
  if (!isSelectedCompanyAdmin.value) {
    errorMessage.value = 'Solo owner o admin pueden editar listas de precios.'
    return
  }
  errorMessage.value = null
  isEditing.value = true
}

const handleCancel = () => { formData.value = { ...snapshot }; isEditing.value = false }

const handleSave = async () => {
  const id = pricelistId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  const problem = validatePricelistForm(formData.value)
  if (problem) { errorMessage.value = problem; return }

  errorMessage.value = null
  isLoading.value = true
  try {
    const result = await update(id, cid, mapFormToPricelist(formData.value))
    if (!result) { errorMessage.value = 'No se pudo actualizar la lista. Revisa que el código no esté repetido.'; return }
    row.value = result
    snapshot = { ...formData.value }
    isEditing.value = false
  } finally {
    isLoading.value = false
  }
}

const handleToggleArchive = async () => {
  const id = pricelistId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  try {
    const ok = isArchived.value ? await restore(id, cid) : await archive(id, cid)
    if (!ok) { errorMessage.value = 'No se pudo cambiar el estado de la lista.'; return }
    await load()
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <CardSheet
    :title="formData.name || 'Lista de precios'"
    :subtitle="formData.code"
    :is-editing="isEditing"
    :is-loading="isLoading"
    :menu-options="menuOptions"
    @back="handleBack"
    @edit="handleEdit"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <template #status>
      <BadgeApp v-if="isArchived" label="Archivada" variant="warning" />
      <BadgeApp v-else-if="formData.is_default" label="Predeterminada" variant="primary" />
      <BadgeApp v-else label="Activa" variant="success" />
    </template>

    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
    >
      {{ errorMessage }}
    </div>

    <PricelistForm v-model="formData" :readonly="!isEditing" />

    <PricelistItemsEditor
      v-if="row && selectedCompanyId"
      :pricelist-id="row.id"
      :company-id="selectedCompanyId"
      :currency="row.currency ?? 'MXN'"
      :can-edit="isSelectedCompanyAdmin && !isArchived"
    />
  </CardSheet>
</template>
