<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  createEmptyPricelistForm,
  mapFormToPricelist,
  validatePricelistForm,
  type PricelistFormData
} from '~/components/Pricelist/Form.vue'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany } = storeToRefs(authStore)
const { create } = usePricelist()

const formData = ref<PricelistFormData>(createEmptyPricelistForm(selectedCompany.value?.currency ?? 'MXN'))
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const handleBack = () => router.push('/admin/pricelists')

const handleSave = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { errorMessage.value = 'Selecciona una empresa.'; return }
  const problem = validatePricelistForm(formData.value)
  if (problem) { errorMessage.value = problem; return }

  errorMessage.value = null
  isSaving.value = true
  try {
    const result = await create(cid, mapFormToPricelist(formData.value))
    if (!result) {
      errorMessage.value = 'No se pudo crear la lista. Revisa que el código no esté repetido y que tengas rol owner o admin.'
      return
    }
    router.push(`/admin/pricelists/${result.id}`)
  } finally {
    isSaving.value = false
  }
}

const handleCancel = () => router.push('/admin/pricelists')
</script>

<template>
  <CardSheet
    title="Nueva lista de precios"
    :is-editing="true"
    :is-loading="isSaving"
    :show-edit-button="false"
    :show-options-button="false"
    :show-footer="false"
    @back="handleBack"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
    >
      {{ errorMessage }}
    </div>

    <PricelistForm v-model="formData" />

    <p class="mt-6 text-sm text-slate-500">
      Después de guardar podrás capturar los precios por producto y por cantidad.
    </p>
  </CardSheet>
</template>
