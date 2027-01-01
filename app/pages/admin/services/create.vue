<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { CrmLeadView } from '~/types/crm.types'
import type { ServiceTypeRow } from '~/types/service.types'
import { createEmptyCrmLeadForm } from '~/components/CrmLead/Form.vue'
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
const { getPartnersByCompany } = usePartner()
const { getCompanyMembers } = useMembership()

const formData = ref<ServiceContractFormData>(
  createEmptyServiceContractForm(selectedCompany.value?.currency ?? 'MXN', localDateKey())
)
const salespersonOptions = ref<{ value: string; label: string }[]>([])
const serviceTypes = ref<ServiceTypeRow[]>([])
const rates = ref<ServiceProductOption[]>([])

// Tarifa base: se guarda como el primer concepto del servicio.
const rateProductId = ref('')
const ratePrice = ref(0)
const rateTax = ref(0)

const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

/** Solo owner/admin: guardar y activar en el mismo paso. */
const activateOnSave = ref(false)

// Servicio que nace de un lead ganado (TRY-171): `?lead=<id>`.
const leadId = computed(() => (typeof route.query.lead === 'string' ? route.query.lead : ''))
const lead = ref<CrmLeadView | null>(null)
const isLoadingLead = ref(!!leadId.value)
/** Datos de contacto del lead: con ellos se busca un contacto parecido o se da de alta. */
const leadContact = ref(createEmptyCrmLeadForm())
const { contacts, partnerOptions, similarContacts, isCreatingPartner, linkContact, createContact } =
  useCrmLeadContact(leadContact, selectedCompanyId, errorMessage)

watch(() => leadContact.value.partner_id, (id) => { if (id) formData.value.partner_id = id })
watch(() => formData.value.partner_id, (id) => { leadContact.value.partner_id = id || null })

const leadContactLabel = computed(() =>
  [leadContact.value.contact_name, leadContact.value.contact_company, leadContact.value.contact_email, leadContact.value.contact_phone]
    .map(value => value.trim()).filter(Boolean).join(' · '))

const leadAmount = computed(() => {
  const amount = Number(lead.value?.amount ?? 0)
  return amount > 0
    ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: lead.value?.currency || 'MXN' }).format(amount)
    : ''
})

/** El responsable del lead no se pudo proponer como vendedor: se avisa quién era y por qué. */
const otherSellerNotice = computed(() => {
  const sellerId = lead.value?.responsible_partner_id
  const name = lead.value?.responsible_display_name
  if (!sellerId || !name || sellerId === authStore.partner?.id) return ''
  if (!isSelectedCompanyAdmin.value) return `El responsable del lead es ${name}. Un owner o administrador puede ponerlo como vendedor.`
  if (salespersonOptions.value.some(o => o.value === sellerId)) return ''
  return `El responsable del lead es ${name}, pero ya no está activo en el equipo.`
})

const willActivate = computed(() => activateOnSave.value && isSelectedCompanyAdmin.value && !!rateProductId.value)

const applyLead = (found: CrmLeadView | null) => {
  // Al cambiar de empresa el lead anterior deja de aplicar, con todo lo que traía.
  if (lead.value && !found) {
    formData.value = createEmptyServiceContractForm(selectedCompany.value?.currency ?? 'MXN', localDateKey())
    leadContact.value = createEmptyCrmLeadForm()
  }
  lead.value = found
  if (!found) return
  const prefill = servicePrefillFromLead(found, salespersonOptions.value.map(o => o.value))
  leadContact.value = {
    ...createEmptyCrmLeadForm(),
    partner_id: prefill.partner_id || null,
    contact_name: found.contact_name ?? '',
    contact_company: found.contact_company ?? '',
    contact_email: found.contact_email ?? '',
    contact_phone: found.contact_phone ?? ''
  }
  formData.value.name = prefill.name
  formData.value.description = prefill.description
  formData.value.partner_id = prefill.partner_id
  if (prefill.currency) formData.value.currency = prefill.currency
  if (prefill.salesperson_partner_id) formData.value.salesperson_partner_id = prefill.salesperson_partner_id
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
  const [partners, types, products, members, foundLead] = await Promise.all([
    getPartnersByCompany(cid),
    getServiceTypes(cid),
    getServiceProducts(cid),
    isSelectedCompanyAdmin.value ? getCompanyMembers(cid, 'team') : Promise.resolve([]),
    leadId.value ? getLeadViewById(leadId.value, cid) : Promise.resolve(null)
  ])
  if (cid !== selectedCompanyId.value) return
  contacts.value = partners
  serviceTypes.value = types
  rates.value = products.filter(p => p.is_rate)
  salespersonOptions.value = toSalespersonOptions(members)
  applyLead(foundLead)
  isLoadingLead.value = false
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
    const origin = lead.value
    const { contract, error } = await create(cid, {
      ...mapFormToServiceContract(formData.value),
      lead_id: origin?.id ?? null
    })
    if (!contract) { errorMessage.value = error ?? 'No se pudo crear el servicio.'; return }
    // El cliente elegido aquí también queda como contacto del lead, si no tenía.
    if (origin?.id && !origin.partner_id) await updateLead(origin.id, cid, { partner_id: contract.partner_id })

    // El servicio ya existe: lo que falle desde aquí se explica en su ficha, no se repite el alta.
    let problem: string | null = null
    if (rateProductId.value) {
      const lineError = await addLine(cid, {
        service_contract_id: contract.id,
        product_id: rateProductId.value,
        description: '',
        quantity: 1,
        unit_price: Number(ratePrice.value),
        tax_rate: Number(rateTax.value) || 0,
        is_base_rate: true,
        sequence: 0
      })
      if (lineError) {
        problem = `El servicio se guardó en borrador, pero no se pudo agregar la tarifa: ${lineError}`
      } else if (willActivate.value) {
        const { error: activationError } = await activate(contract.id)
        if (activationError) problem = `El servicio se guardó en borrador, pero no se pudo activar: ${activationError}`
      }
    }
    if (problem) {
      useState<ServiceCreationNotice | null>('service-creation-notice', () => null).value = { contractId: contract.id, message: problem }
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
    :is-loading="isSaving || isLoadingLead"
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
      class="mb-6 rounded-2xl border border-indigo-100 bg-indigo-50 px-6 py-4 text-sm text-indigo-900"
      role="status"
    >
      <p>
        Estos datos vienen del lead
        <NuxtLink :to="`/admin/crm/leads/${lead.id}`" class="font-semibold underline">#{{ lead.lead_number }} · {{ lead.name }}</NuxtLink>.
        Falta indicar la vigencia y la tarifa.
      </p>
      <p v-if="leadAmount" class="mt-1">Monto estimado en el lead: {{ leadAmount }}.</p>
      <p v-if="otherSellerNotice" class="mt-1">{{ otherSellerNotice }}</p>
    </div>
    <p
      v-else-if="leadId && !isLoadingLead"
      class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-800"
      role="status"
    >
      No encontramos ese lead en esta empresa. Puedes crear el servicio sin ligarlo.
    </p>

    <section
      v-if="lead && !formData.partner_id"
      class="mb-6 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4"
      aria-labelledby="service-lead-contact-title"
    >
      <div>
        <h4 id="service-lead-contact-title" class="text-base font-medium text-slate-700">Falta el cliente</h4>
        <p class="mt-1 text-sm text-slate-500">
          El lead no tiene un contacto ligado. Elígelo en «Cliente»<template v-if="leadContactLabel">
            o créalo con los datos del lead: {{ leadContactLabel }}</template>.
        </p>
      </div>
      <PartnerDuplicateNotice :matches="similarContacts" selectable @select="linkContact" />
      <BtnApp v-if="leadContactLabel" variant="secondary" size="sm" :loading="isCreatingPartner" @click="createContact">
        Crear contacto
      </BtnApp>
    </section>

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
      class="mt-6 flex cursor-pointer items-start gap-3 text-sm text-slate-700"
    >
      <input
        v-model="activateOnSave"
        type="checkbox"
        class="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
      >
      <span>
        Activar el servicio al guardar
        <span class="block text-slate-500">Empieza a generar las órdenes desde la fecha de inicio. Si falta agregar cargos extra, actívalo después.</span>
      </span>
    </label>

    <p v-if="!willActivate" class="mt-6 text-sm text-slate-500">
      El servicio se guarda en borrador. Después de guardar podrás agregar cargos extra
      <template v-if="isSelectedCompanyAdmin">y activarlo.</template>
      <template v-else>; un owner o administrador lo activa.</template>
    </p>
  </CardSheet>
</template>
