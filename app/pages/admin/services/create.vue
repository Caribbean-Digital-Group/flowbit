<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { ServiceTypeRow } from '~/types/service.types'
import {
  createEmptyServiceContractForm,
  mapFormToServiceContract,
  validateServiceContractForm,
  type ServiceContractFormData
} from '~/components/ServiceContract/Form.vue'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { create, addLine } = useServiceContract()
const { getByCompany: getServiceTypes } = useServiceType()
const { getServiceProducts } = useServiceRateOptions()
const { getPartnersByCompany } = usePartner()
const { getCompanyMembers } = useMembership()

const formData = ref<ServiceContractFormData>(
  createEmptyServiceContractForm(selectedCompany.value?.currency ?? 'MXN', localDateKey())
)
const partnerOptions = ref<{ value: string; label: string }[]>([])
const salespersonOptions = ref<{ value: string; label: string }[]>([])
const serviceTypes = ref<ServiceTypeRow[]>([])
const rates = ref<ServiceProductOption[]>([])

// Tarifa base: se guarda como el primer concepto del servicio.
const rateProductId = ref('')
const ratePrice = ref(0)
const rateTax = ref(0)

const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const typeOptions = computed(() => serviceTypes.value.map(t => ({ value: t.id, label: t.name })))
const rateOptions = computed(() => rates.value.map(r => ({ value: r.value, label: r.label })))

const applyRate = (productId: string) => {
  const product = rates.value.find(r => r.value === productId)
  if (!product) return
  rateProductId.value = product.value
  ratePrice.value = product.sale_price
  rateTax.value = product.tax_rate
}

const loadOptions = async () => {
  const cid = selectedCompanyId.value
  if (!cid) return
  const [partners, types, products, members] = await Promise.all([
    getPartnersByCompany(cid, { active: true }),
    getServiceTypes(cid),
    getServiceProducts(cid),
    isSelectedCompanyAdmin.value ? getCompanyMembers(cid, 'team') : Promise.resolve([])
  ])
  partnerOptions.value = partners.map(p => ({ value: p.id, label: (p.display_name?.trim() || p.name)?.trim() || p.id }))
  serviceTypes.value = types
  rates.value = products.filter(p => p.is_rate)
  salespersonOptions.value = toSalespersonOptions(members)
  if (!formData.value.salesperson_partner_id) formData.value.salesperson_partner_id = authStore.partner?.id ?? ''
}

watch(selectedCompanyId, loadOptions, { immediate: true })

// Al elegir el tipo se proponen su periodicidad y su tarifa; después se pueden cambiar.
watch(() => formData.value.service_type_id, (typeId) => {
  const type = serviceTypes.value.find(t => t.id === typeId)
  if (!type) return
  formData.value.billing = serviceBillingKey(type.default_billing_period, type.default_billing_interval)
  if (type.default_rate_product_id && !rateProductId.value) applyRate(type.default_rate_product_id)
})

const handleRateChange = (value: unknown) => {
  if (typeof value === 'string') applyRate(value)
}

const handleBack = () => router.push('/admin/services')

const handleSave = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { errorMessage.value = 'Selecciona una empresa.'; return }
  const problem = validateServiceContractForm(formData.value)
  if (problem) { errorMessage.value = problem; return }
  if (rateProductId.value && Number(ratePrice.value) < 0) { errorMessage.value = 'La tarifa no puede ser negativa.'; return }

  errorMessage.value = null
  isSaving.value = true
  try {
    const { contract, error } = await create(cid, mapFormToServiceContract(formData.value))
    if (!contract) { errorMessage.value = error ?? 'No se pudo crear el servicio.'; return }
    if (rateProductId.value) {
      // Si la tarifa no se guarda, el servicio queda en borrador y la ficha avisa que falta.
      await addLine(cid, {
        service_contract_id: contract.id,
        product_id: rateProductId.value,
        description: '',
        quantity: 1,
        unit_price: Number(ratePrice.value),
        tax_rate: Number(rateTax.value) || 0,
        is_base_rate: true,
        sequence: 0
      })
    }
    router.push(`/admin/services/${contract.id}`)
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <CardSheet
    title="Nuevo servicio"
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

    <ServiceContractForm
      v-model="formData"
      :partner-options="partnerOptions"
      :type-options="typeOptions"
      :salesperson-options="salespersonOptions"
      :can-assign-salesperson="isSelectedCompanyAdmin"
      :salesperson-name="authStore.partnerDisplayName ?? ''"
    />

    <h4 class="mt-8 text-base font-medium text-slate-700 border-b border-slate-100 pb-2">
      Tarifa base
    </h4>
    <p
      v-if="rates.length === 0"
      class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
      role="status"
    >
      Todavía no hay tarifas. Marca un producto como «tarifa de servicio» en
      <NuxtLink to="/admin/products" class="font-medium underline">Productos</NuxtLink>
      y agrégala después desde la ficha del servicio.
    </p>
    <div v-else class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-4">
      <FormSelect
        id="service-rate-product"
        v-model="rateProductId"
        class="lg:col-span-2"
        label="Tarifa"
        placeholder="Selecciona la tarifa"
        :options="rateOptions"
        size="md"
        @change="handleRateChange"
      />
      <FormInput
        id="service-rate-price"
        v-model="ratePrice"
        type="number"
        label="Precio por periodo, sin impuestos"
        :min="0"
        step="0.01"
        size="md"
      />
      <FormInput
        id="service-rate-tax"
        v-model="rateTax"
        type="number"
        label="IVA %"
        :min="0"
        :max="100"
        step="0.01"
        size="md"
      />
    </div>

    <p class="mt-6 text-sm text-slate-500">
      El servicio se guarda en borrador. Después de guardar podrás agregar cargos extra
      <template v-if="isSelectedCompanyAdmin">y activarlo.</template>
      <template v-else>; un owner o administrador lo activa.</template>
    </p>
  </CardSheet>
</template>
