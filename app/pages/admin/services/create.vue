<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { CrmLeadView } from '~/types/crm.types'
import type { Tables } from '~/types/database.types'
import type { ServiceTypeRow } from '~/types/service.types'
import {
  createEmptyServiceContractForm,
  mapFormToServiceContract,
  validateServiceContractForm,
  type ServiceContractFormData
} from '~/components/ServiceContract/Form.vue'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { create, addLine, activate } = useServiceContract()
const { getLeadViewById, updateLead } = useCrmLead()
const { getByCompany: getServiceTypes } = useServiceType()
const { getServiceProducts } = useServiceRateOptions()
const { getPartnersByCompany, createPartner } = usePartner()
const { getCompanyMembers } = useMembership()

const formData = ref<ServiceContractFormData>(
  createEmptyServiceContractForm(selectedCompany.value?.currency ?? 'MXN', localDateKey())
)
const partners = shallowRef<Tables<'partner'>[]>([])
const partnerOptions = computed(() => partners.value.map(p => ({ value: p.id, label: (p.display_name?.trim() || p.name)?.trim() || p.id })))
const salespersonOptions = ref<{ value: string; label: string }[]>([])
const serviceTypes = ref<ServiceTypeRow[]>([])
const rates = ref<ServiceProductOption[]>([])

// Tarifa base: se guarda como el primer concepto del servicio.
const rateProductId = ref('')
const ratePrice = ref(0)
const rateTax = ref(0)

const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

// Origen del alta (TRY-171): `?lead=<id>` al ganar un lead, `?partner=<id>` desde la ficha del contacto.
const queryValue = (value: unknown): string => {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}
const leadParam = computed(() => queryValue(route.query.lead))
const partnerParam = computed(() => queryValue(route.query.partner))
const lead = shallowRef<CrmLeadView | null>(null)
const leadNotFound = ref(false)
const isCreatingPartner = ref(false)
// Owner/admin pueden dejar el servicio activo en el mismo paso.
const activateOnSave = ref(false)

/** El lead ganado aún no tiene contacto: hay que elegirlo o darlo de alta antes de guardar. */
const leadNeedsPartner = computed(() => lead.value !== null && !lead.value.partner_id && !formData.value.partner_id)

const leadContact = computed(() => (lead.value
  ? leadContactDraft({
      contact_name: lead.value.contact_name ?? '',
      contact_company: lead.value.contact_company ?? '',
      contact_email: lead.value.contact_email ?? '',
      contact_phone: lead.value.contact_phone ?? ''
    })
  : null))

const partnerIndex = computed(() => buildMatchIndex(partners.value))
const similarPartners = computed(() =>
  leadNeedsPartner.value && leadContact.value ? findSimilarPartners(partnerIndex.value, leadContact.value) : []
)

const usePartnerForLead = (partner: Tables<'partner'>) => {
  formData.value.partner_id = partner.id
  errorMessage.value = null
}

const createPartnerFromLead = async () => {
  const cid = selectedCompanyId.value
  if (!cid || isCreatingPartner.value) return
  if (!leadContact.value) {
    errorMessage.value = 'El lead no tiene nombre de contacto ni de empresa. Elige un cliente existente.'
    return
  }
  isCreatingPartner.value = true
  errorMessage.value = null
  try {
    const created = await createPartner(cid, leadContact.value)
    if (!created) { errorMessage.value = 'No se pudo crear el contacto. Verifica tus permisos.'; return }
    partners.value = [...partners.value, created]
    formData.value.partner_id = created.id
  } finally {
    isCreatingPartner.value = false
  }
}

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
  const [partnerList, types, products, members, leadView] = await Promise.all([
    getPartnersByCompany(cid, { active: true }),
    getServiceTypes(cid),
    getServiceProducts(cid),
    isSelectedCompanyAdmin.value ? getCompanyMembers(cid, 'team') : Promise.resolve([]),
    leadParam.value ? getLeadViewById(leadParam.value, cid) : Promise.resolve(null)
  ])
  partners.value = partnerList
  serviceTypes.value = types
  rates.value = products.filter(p => p.is_rate)
  salespersonOptions.value = toSalespersonOptions(members)
  lead.value = leadView
  leadNotFound.value = Boolean(leadParam.value) && !leadView

  if (leadView) {
    const prefill = serviceContractPrefillFromLead(leadView, {
      canAssignSalesperson: isSelectedCompanyAdmin.value,
      teamPartnerIds: salespersonOptions.value.map(o => o.value)
    })
    // El cliente del lead puede estar archivado: solo se propone si sigue en la lista.
    const partnerId = partnerList.some(p => p.id === prefill.partner_id) ? prefill.partner_id : ''
    formData.value = { ...formData.value, ...prefill, partner_id: partnerId }
  } else if (partnerParam.value && partnerList.some(p => p.id === partnerParam.value)) {
    formData.value.partner_id = partnerParam.value
  }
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

const handleBack = () => router.push(lead.value?.id ? `/admin/crm/leads/${lead.value.id}` : '/admin/services')

const handleSave = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { errorMessage.value = 'Selecciona una empresa.'; return }
  const problem = validateServiceContractForm(formData.value)
  if (problem) { errorMessage.value = problem; return }
  if (rateProductId.value && Number(ratePrice.value) < 0) { errorMessage.value = 'La tarifa no puede ser negativa.'; return }

  errorMessage.value = null
  isSaving.value = true
  try {
    const leadId = lead.value?.id ?? null
    const { contract, error } = await create(cid, { ...mapFormToServiceContract(formData.value), lead_id: leadId })
    if (!contract) { errorMessage.value = error ?? 'No se pudo crear el servicio.'; return }
    // El lead se queda con el cliente elegido aquí; si falla, el servicio ya guarda a los dos.
    if (leadId && !lead.value?.partner_id) await updateLead(leadId, cid, { partner_id: contract.partner_id })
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
    if (activateOnSave.value && isSelectedCompanyAdmin.value && rateProductId.value) {
      const activation = await activate(contract.id)
      // El servicio ya existe: su ficha avisa que quedó en borrador y deja activarlo ahí.
      if (!activation.contract) {
        await router.push({ path: `/admin/services/${contract.id}`, query: { activar: 'pendiente' } })
        return
      }
    }
    await router.push(`/admin/services/${contract.id}`)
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

    <div
      v-if="lead"
      class="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50 px-5 py-3 text-sm text-emerald-800"
      role="status"
    >
      Servicio del lead
      <NuxtLink :to="`/admin/crm/leads/${lead.id}`" class="font-semibold underline">
        #{{ lead.lead_number }} · {{ lead.name }}
      </NuxtLink>.
      El cliente, el vendedor, el nombre y la descripción vienen del lead; puedes cambiarlos.
    </div>
    <div
      v-else-if="leadNotFound"
      class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800"
      role="status"
    >
      No se encontró el lead de origen en esta empresa. El servicio se guardará sin lead.
    </div>

    <div
      v-if="leadNeedsPartner"
      class="mb-6 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900"
      role="status"
    >
      <p>
        <span class="font-semibold">Este lead todavía no tiene un contacto.</span>
        Un servicio necesita un cliente: elige uno en el campo «Cliente» o dalo de alta con los datos del lead.
      </p>
      <PartnerDuplicateNotice :matches="similarPartners" selectable @select="usePartnerForLead" />
      <BtnApp
        v-if="leadContact"
        variant="secondary"
        size="sm"
        :loading="isCreatingPartner"
        loading-text="Creando…"
        @click="createPartnerFromLead"
      >
        Crear contacto «{{ leadContact.name }}»
      </BtnApp>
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

    <label
      v-if="isSelectedCompanyAdmin && rateProductId"
      class="mt-6 flex items-start gap-3 text-sm text-slate-700"
    >
      <input
        id="service-activate-on-save"
        v-model="activateOnSave"
        type="checkbox"
        class="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
      >
      <span>
        <span class="font-medium">Activar al guardar</span>
        <span class="block text-xs text-slate-500">
          Empieza a generar las órdenes de cobro desde la fecha de inicio. Sin marcar, el servicio queda en borrador.
        </span>
      </span>
    </label>

    <p class="mt-6 text-sm text-slate-500">
      <template v-if="activateOnSave && isSelectedCompanyAdmin && rateProductId">
        El servicio se guarda y se activa. Los cargos extra se agregan desde su ficha.
      </template>
      <template v-else>
        El servicio se guarda en borrador. Después de guardar podrás agregar cargos extra
        <template v-if="isSelectedCompanyAdmin">y activarlo.</template>
        <template v-else>; un owner o administrador lo activa.</template>
      </template>
    </p>
  </CardSheet>
</template>
