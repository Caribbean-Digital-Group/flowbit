<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import { createEmptyPartnerForm, type PartnerFormData } from '~/components/Partner/Form.vue'
import type { Database, Tables, TablesUpdate } from '~/types/database.types'

definePageMeta({
  layout: 'admin'
})

type Partner = Tables<'partner'>
type OrderView = Database['public']['Views']['v_orders']['Row']
type LeadView = Database['public']['Views']['v_crm_leads']['Row']

const route = useRoute()
const router = useRouter()
const { getPartnerById, updatePartner, archivePartner, restorePartner } = usePartner()
const { getOrdersByPartner } = useOrder()
const { getLeadsByPartner } = useCrmLead()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)

const isLoading = ref(false)
const isLoadingMetrics = ref(false)
const errorMessage = ref<string | null>(null)
const partner = ref<Partner | null>(null)
const partnerForm = ref<PartnerFormData>(createEmptyPartnerForm())
const initialForm = ref<PartnerFormData>(createEmptyPartnerForm())
const partnerOrders = ref<OrderView[]>([])
const partnerLeads = ref<LeadView[]>([])
const isEditing = ref(false)
const isArchived = computed(() => partner.value?.active === false)

const partnerId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? raw[0] : raw
})

// Fusionar con otro contacto (TRY-123)
const { getPartnersByCompany } = usePartner()
const isMergeOpen = ref(false)
const mergeCandidates = shallowRef<Partner[]>([])

const openMerge = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  mergeCandidates.value = await getPartnersByCompany(companyId, { active: true })
  isMergeOpen.value = true
}

const menuOptions = computed<MenuOption[]>(() => [
  ...(isSelectedCompanyAdmin.value
    ? [{
        id: 'merge',
        label: 'Fusionar en otro contacto',
        icon: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4',
        action: () => void openMerge()
      }]
    : []),
  {
    id: 'statement',
    label: 'Estado de cuenta (cliente)',
    icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    action: () => void router.push(`/admin/reports/receivables/${partnerId.value}`)
  },
  {
    id: 'statement-supplier',
    label: 'Estado de cuenta (proveedor)',
    icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    action: () => void router.push(`/admin/reports/receivables/${partnerId.value}?kind=purchase`)
  },
  isArchived.value
    ? {
        id: 'restore',
        label: 'Restaurar',
        icon: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
        action: () => void handleRestore()
      }
    : {
        id: 'archive',
        label: 'Archivar',
        icon: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4',
        action: () => void handleArchive(),
        variant: 'warning'
      }
])

const metadata = computed(() => {
  const current = partner.value
  return {
    createdBy: current?.created_by ?? '—',
    createdAt: current?.created_at ?? '',
    updatedBy: current?.updated_by ?? '—',
    updatedAt: current?.updated_at ?? ''
  }
})

const partnerTypeLabel = computed(() =>
  partner.value?.company_type === 'company' ? 'Empresa' : 'Persona'
)

const mapPartnerToForm = (value: Partner): PartnerFormData => ({
  name: value.name ?? '',
  display_name: value.display_name ?? '',
  email: value.email ?? '',
  phone: value.phone ?? '',
  mobile: value.mobile ?? '',
  website: value.website ?? '',
  street: value.street ?? '',
  street2: value.street2 ?? '',
  city: value.city ?? '',
  state: value.state ?? '',
  zip: value.zip ?? '',
  country_code: value.country_code ?? '',
  vat: value.vat ?? '',
  function: value.function ?? '',
  credit_limit: value.credit_limit ?? 0,
  comment: value.comment ?? ''
})

const mapFormToPartnerUpdate = (value: PartnerFormData): TablesUpdate<'partner'> => ({
  name: value.name.trim(),
  display_name: value.display_name.trim() || null,
  email: value.email.trim() || null,
  phone: value.phone.trim() || null,
  mobile: value.mobile.trim() || null,
  website: value.website.trim() || null,
  street: value.street.trim() || null,
  street2: value.street2.trim() || null,
  city: value.city.trim() || null,
  state: value.state.trim() || null,
  zip: value.zip.trim() || null,
  country_code: value.country_code.trim() || null,
  vat: value.vat.trim() || null,
  function: value.function.trim() || null,
  credit_limit: Number.isFinite(value.credit_limit) ? value.credit_limit : 0,
  comment: value.comment.trim() || null
})

const loadPartner = async (): Promise<void> => {
  const id = partnerId.value
  const companyId = selectedCompanyId.value

  if (!id) {
    errorMessage.value = 'No se recibió un identificador de cliente válido.'
    return
  }

  isLoading.value = true
  isLoadingMetrics.value = true
  errorMessage.value = null

  try {
    const [partnerData, orderList, leadList] = await Promise.all([
      getPartnerById(id),
      companyId ? getOrdersByPartner(id, companyId) : Promise.resolve([]),
      companyId ? getLeadsByPartner(id, companyId) : Promise.resolve([])
    ])

    if (!partnerData) {
      errorMessage.value = 'No se encontró el cliente solicitado o no tienes acceso.'
      return
    }

    partner.value = partnerData
    const mapped = mapPartnerToForm(partnerData)
    partnerForm.value = mapped
    initialForm.value = { ...mapped }

    partnerOrders.value = orderList
    partnerLeads.value = leadList
  } finally {
    isLoading.value = false
    isLoadingMetrics.value = false
  }
}

const handleBack = () => {
  router.push('/admin/partners')
}

const handleEdit = () => {
  errorMessage.value = null
  isEditing.value = true
}

const handleCancel = () => {
  partnerForm.value = { ...initialForm.value }
  isEditing.value = false
  errorMessage.value = null
}

const handleSave = async () => {
  const id = partnerId.value
  if (!id || !partner.value) return

  if (!partnerForm.value.name.trim()) {
    errorMessage.value = 'El nombre es obligatorio.'
    return
  }

  isLoading.value = true
  errorMessage.value = null

  try {
    const saved = await updatePartner(id, mapFormToPartnerUpdate(partnerForm.value))
    if (!saved) {
      errorMessage.value = 'No se pudo guardar el cliente. Verifica tus permisos de edición.'
      return
    }

    partner.value = saved
    const mapped = mapPartnerToForm(saved)
    partnerForm.value = mapped
    initialForm.value = { ...mapped }
    isEditing.value = false
  } finally {
    isLoading.value = false
  }
}

const handleArchive = async () => {
  const id = partnerId.value
  if (!id) return

  isLoading.value = true
  errorMessage.value = null

  try {
    const ok = await archivePartner(id)
    if (!ok) {
      errorMessage.value = 'No se pudo archivar el contacto. Solo un owner o admin de la empresa puede hacerlo.'
      return
    }

    router.push('/admin/partners')
  } finally {
    isLoading.value = false
  }
}

const handleRestore = async () => {
  const id = partnerId.value
  if (!id) return

  isLoading.value = true
  errorMessage.value = null
  const ok = await restorePartner(id)
  isLoading.value = false

  if (!ok) {
    errorMessage.value = 'No se pudo restaurar el contacto. Solo un owner o admin de la empresa puede hacerlo.'
    return
  }
  await loadPartner()
}

watch([partnerId, selectedCompanyId], () => {
  isEditing.value = false
  void loadPartner()
}, { immediate: true })
</script>

<template>
  <CardSheet
    :title="partnerForm.name || 'Cliente sin nombre'"
    :subtitle="partnerForm.email"
    :is-editing="isEditing"
    :is-loading="isLoading"
    :created-by="metadata.createdBy"
    :created-at="metadata.createdAt"
    :updated-by="metadata.updatedBy"
    :updated-at="metadata.updatedAt"
    :menu-options="menuOptions"
    @back="handleBack"
    @edit="handleEdit"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <template #status>
      <BadgeApp :label="partnerTypeLabel" variant="primary" />
      <BadgeApp v-if="isArchived" label="Archivado" variant="warning" />
    </template>

    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
    >
      {{ errorMessage }}
    </div>

    <PartnerCreditStatus
      v-if="partner"
      class="mb-6"
      :company-id="selectedCompanyId"
      :partner-id="partner.id"
      :credit-limit="partner.credit_limit ?? 0"
    />

    <PartnerForm v-model="partnerForm" :readonly="!isEditing" />

    <PartnerPricelistCard
      v-if="partner"
      :company-id="selectedCompanyId"
      :partner-id="partner.id"
      :can-edit="isSelectedCompanyAdmin"
    />

    <PartnerServicesCard
      v-if="partner"
      :company-id="selectedCompanyId"
      :partner-id="partner.id"
    />

    <PartnerEmployeeCard
      v-if="partner && partner.company_type !== 'company'"
      :partner-id="partner.id"
    />

    <PartnerMetricsPanel
      :orders="partnerOrders"
      :leads="partnerLeads"
      :loading="isLoadingMetrics"
      :partner-id="partner?.id ?? null"
    />

    <PartnerMergeModal
      v-if="partner && selectedCompanyId"
      v-model="isMergeOpen"
      :company-id="selectedCompanyId"
      :source="partner"
      :candidates="mergeCandidates"
      @merged="targetId => navigateTo(`/admin/partners/${targetId}`, { replace: true })"
    />
  </CardSheet>
</template>
