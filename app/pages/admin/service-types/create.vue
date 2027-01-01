<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  createEmptyServiceTypeForm,
  mapFormToServiceType,
  validateServiceTypeForm,
  type ServiceTypeFormData
} from '~/components/ServiceType/Form.vue'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId } = storeToRefs(authStore)
const { create } = useServiceType()
const { getServiceProducts } = useServiceRateOptions()

const formData = ref<ServiceTypeFormData>(createEmptyServiceTypeForm())
const rateOptions = ref<{ value: string; label: string }[]>([])
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

watch(selectedCompanyId, async (cid) => {
  rateOptions.value = cid ? (await getServiceProducts(cid)).filter(p => p.is_rate) : []
}, { immediate: true })

const handleBack = () => router.push('/admin/service-types')

const handleSave = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { errorMessage.value = 'Selecciona una empresa.'; return }
  const problem = validateServiceTypeForm(formData.value)
  if (problem) { errorMessage.value = problem; return }

  errorMessage.value = null
  isSaving.value = true
  try {
    const result = await create(cid, mapFormToServiceType(formData.value))
    if (!result) {
      errorMessage.value = 'No se pudo crear el tipo. Revisa que el nombre no esté repetido y que tengas rol owner o admin.'
      return
    }
    router.push('/admin/service-types')
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <CardSheet
    title="Nuevo tipo de servicio"
    :is-editing="true"
    :is-loading="isSaving"
    :show-edit-button="false"
    :show-options-button="false"
    :show-footer="false"
    @back="handleBack"
    @save="handleSave"
    @cancel="handleBack"
  >
    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </div>

    <ServiceTypeForm v-model="formData" :rate-options="rateOptions" />
  </CardSheet>
</template>
