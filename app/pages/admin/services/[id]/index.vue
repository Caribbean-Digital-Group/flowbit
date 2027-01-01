<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import type { ServiceContractAction } from '~/components/ServiceContract/ActionDialog.vue'
import type {
  ServiceContractEventView,
  ServiceContractLineView,
  ServiceContractView
} from '~/composables/useServiceContract'
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { ServiceContractRow } from '~/types/service.types'
import {
  createEmptyServiceContractForm,
  mapFormToServiceContract,
  mapServiceContractToForm,
  validateServiceContractForm,
  type ServiceContractFormData
} from '~/components/ServiceContract/Form.vue'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getById, update, setActive, getEvents } = useServiceContract()
const { getByCompany: getServiceTypes } = useServiceType()
const { getServiceProducts } = useServiceRateOptions()
const { getPartnersByCompany } = usePartner()
const { getCompanyMembers } = useMembership()

const contractId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? raw[0] : raw
})

const row = ref<ServiceContractView | null>(null)
const lines = ref<ServiceContractLineView[]>([])
// shallowRef: `details` es JSON recursivo y desenvolverlo con ref() desborda el tipado.
const events = shallowRef<ServiceContractEventView[]>([])
const partnerOptions = ref<{ value: string; label: string }[]>([])
const typeOptions = ref<{ value: string; label: string }[]>([])
const salespersonOptions = ref<{ value: string; label: string }[]>([])
const rateOptions = ref<ServiceProductOption[]>([])

const isEditing = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)
const formData = ref<ServiceContractFormData>(createEmptyServiceContractForm())
let snapshot: ServiceContractFormData = createEmptyServiceContractForm()

const dialogOpen = ref(false)
const dialogAction = ref<ServiceContractAction | null>(null)
const linesRefreshKey = ref(0)
const chargesRefreshKey = ref(0)

const today = localDateKey()

const status = computed(() => row.value?.status ?? 'draft')
const isArchived = computed(() => row.value?.active === false)
const isOwnDraft = computed(() => status.value === 'draft' && !!row.value && row.value.created_by === authStore.user?.id)
/** Owner/admin edita siempre; un miembro, solo el borrador que creó. Lo mismo impone el RLS. */
const canEdit = computed(() => !isArchived.value && status.value !== 'cancelled' && (isSelectedCompanyAdmin.value || isOwnDraft.value))
const baseRate = computed(() => currentServiceBaseRate(lines.value))
const totals = computed(() => {
  const start = row.value?.start_date ?? today
  return serviceContractTotals(lines.value, start > today ? start : today)
})

const personName = (person: { name: string; display_name: string | null } | null): string =>
  person?.display_name?.trim() || person?.name?.trim() || ''

const money = (amount: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: row.value?.currency || 'MXN' }).format(amount)

const daysToExpiry = computed(() => (row.value ? serviceDaysToExpiry(row.value.end_date, today) : 0))
const isExpiring = computed(() => !!row.value && isServiceContractExpiring(row.value, today))

const expiryLabel = computed((): string => {
  if (!row.value) return ''
  if (daysToExpiry.value < 0) return 'Vencido'
  if (daysToExpiry.value === 0) return 'Vence hoy'
  return `Faltan ${daysToExpiry.value} ${daysToExpiry.value === 1 ? 'día' : 'días'}`
})

/** El último intento de cobrar falló: se avisa arriba, además de quedar en el historial. */
const chargeFailure = computed(() => (status.value === 'active' ? latestServiceChargeFailure(events.value) : null))

const eventDateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

/** Historial listo para pintar: el JSON de cada evento se traduce aquí, no en la plantilla. */
const historyItems = computed(() => events.value.map(event => ({
  id: event.id,
  label: serviceContractEventLabel(event.event_type),
  detail: describeServiceContractEvent(event.event_type, event.details, row.value?.currency ?? 'MXN'),
  note: event.note ?? '',
  when: eventDateFormat.format(new Date(event.created_at)),
  actor: personName(event.actor)
})))

const ICONS = {
  activate: 'M5 13l4 4L19 7',
  rate: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  pause: 'M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z',
  resume: 'M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664zM21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  renew: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
  cancel: 'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z',
  archive: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4'
}

const openDialog = (action: ServiceContractAction) => {
  errorMessage.value = null
  dialogAction.value = action
  dialogOpen.value = true
}

const menuOptions = computed<MenuOption[]>(() => {
  const options: MenuOption[] = []
  const current = status.value
  if (isArchived.value) {
    if (isSelectedCompanyAdmin.value) {
      options.push({ id: 'restore', label: 'Restaurar', icon: ICONS.renew, action: () => void handleToggleArchive() })
    }
    return options
  }
  if (isSelectedCompanyAdmin.value) {
    if (current === 'draft') options.push({ id: 'activate', label: 'Activar servicio', icon: ICONS.activate, action: () => openDialog('activate'), variant: 'success' })
    if (current === 'paused') options.push({ id: 'resume', label: 'Reanudar', icon: ICONS.resume, action: () => openDialog('resume'), variant: 'success' })
    if (current === 'active' || current === 'paused') options.push({ id: 'rate', label: 'Cambiar tarifa', icon: ICONS.rate, action: () => openDialog('rate') })
    if (current === 'active') options.push({ id: 'pause', label: 'Pausar', icon: ICONS.pause, action: () => openDialog('pause'), variant: 'warning' })
    if (current === 'active' || current === 'paused' || current === 'ended') options.push({ id: 'renew', label: 'Renovar contrato', icon: ICONS.renew, action: () => openDialog('renew') })
    if (current === 'draft' || current === 'active' || current === 'paused') options.push({ id: 'cancel', label: 'Cancelar servicio', icon: ICONS.cancel, action: () => openDialog('cancel'), variant: 'danger' })
  }
  // Archivar: solo lo que ya no cobra. Un servicio activo o pausado primero se cancela.
  const archivable = current === 'draft' || current === 'ended' || current === 'cancelled'
  if (archivable && (isSelectedCompanyAdmin.value || isOwnDraft.value)) {
    options.push({ id: 'archive', label: 'Archivar', icon: ICONS.archive, action: () => void handleToggleArchive(), variant: 'danger' })
  }
  return options
})

const applyRow = (found: ServiceContractView) => {
  row.value = found
  const mapped = mapServiceContractToForm(found)
  formData.value = mapped
  snapshot = { ...mapped }
}

const loadEvents = async () => {
  events.value = contractId.value ? await getEvents(contractId.value) : []
}

/** El alta pidió activar el servicio y no se pudo: ya está guardado en borrador y aquí se explica por qué. */
const showCreationNotice = () => {
  const pending = useState<ServiceCreationNotice | null>('service-creation-notice', () => null)
  if (!pending.value) return
  if (pending.value.contractId === contractId.value) errorMessage.value = pending.value.message
  pending.value = null
}

const load = async () => {
  const id = contractId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const found = await getById(id, cid)
    if (!found) { errorMessage.value = 'Servicio no encontrado.'; row.value = null; return }
    applyRow(found)
    await loadEvents()
    showCreationNotice()
  } finally {
    isLoading.value = false
  }
}

const loadOptions = async () => {
  const cid = selectedCompanyId.value
  if (!cid) return
  const [partners, types, products, members] = await Promise.all([
    getPartnersByCompany(cid, { active: true }),
    getServiceTypes(cid, { includeArchived: true }),
    getServiceProducts(cid),
    isSelectedCompanyAdmin.value ? getCompanyMembers(cid, 'team') : Promise.resolve([])
  ])
  partnerOptions.value = partners.map(p => ({ value: p.id, label: (p.display_name?.trim() || p.name)?.trim() || p.id }))
  typeOptions.value = types.map(t => ({ value: t.id, label: t.active ? t.name : `${t.name} (archivado)` }))
  rateOptions.value = products.filter(p => p.is_rate)
  salespersonOptions.value = toSalespersonOptions(members)
}

watch([contractId, selectedCompanyId], () => { isEditing.value = false; void load(); void loadOptions() }, { immediate: true })

/** El cliente del servicio siempre aparece en el selector, aunque el contacto ya esté archivado. */
const partnerOptionsWithCurrent = computed(() => {
  const current = row.value
  if (!current || partnerOptions.value.some(o => o.value === current.partner_id)) return partnerOptions.value
  return [{ value: current.partner_id, label: personName(current.partner) || 'Cliente' }, ...partnerOptions.value]
})

const handleBack = () => router.push('/admin/services')

const handleEdit = () => {
  if (!canEdit.value) {
    errorMessage.value = 'Solo owner o admin pueden editar un servicio que ya no es tu borrador.'
    return
  }
  errorMessage.value = null
  isEditing.value = true
}

const handleCancel = () => { formData.value = { ...snapshot }; isEditing.value = false }

const handleSave = async () => {
  const id = contractId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  const problem = validateServiceContractForm(formData.value)
  if (problem) { errorMessage.value = problem; return }
  if (!formData.value.contract_number.trim()) { errorMessage.value = 'El número de contrato no puede quedar vacío.'; return }

  errorMessage.value = null
  isLoading.value = true
  try {
    const { contract, error } = await update(id, cid, mapFormToServiceContract(formData.value))
    if (!contract) { errorMessage.value = error ?? 'No se pudo guardar el servicio.'; return }
    isEditing.value = false
    await load()
  } finally {
    isLoading.value = false
  }
}

const handleToggleArchive = async () => {
  const id = contractId.value
  const cid = selectedCompanyId.value
  if (!id || !cid) return
  isLoading.value = true
  try {
    const problem = await setActive(id, cid, isArchived.value)
    if (problem) { errorMessage.value = problem; return }
    await load()
  } finally {
    isLoading.value = false
  }
}

// La acción devuelve el servicio ya actualizado; se vuelve a leer para traer nombres, conceptos e historial.
const handleActionDone = async (_contract: ServiceContractRow) => {
  linesRefreshKey.value += 1
  chargesRefreshKey.value += 1
  await load()
}
</script>

<template>
  <CardSheet
    :title="formData.name || 'Servicio'"
    :subtitle="row ? `${row.contract_number} · ${personName(row.partner) || 'Sin cliente'}` : ''"
    :is-editing="isEditing"
    :is-loading="isLoading"
    :show-edit-button="canEdit"
    :menu-options="menuOptions"
    @back="handleBack"
    @edit="handleEdit"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <template #status>
      <BadgeApp v-if="isArchived" label="Archivado" variant="secondary" />
      <BadgeApp
        v-else
        :label="SERVICE_CONTRACT_STATUS_LABELS[status]"
        :variant="SERVICE_CONTRACT_STATUS_VARIANTS[status]"
      />
    </template>

    <template v-if="row && status === 'draft' && isSelectedCompanyAdmin && !isArchived && !isEditing" #headerActions>
      <BtnApp variant="primary" size="sm" :disabled="!baseRate" @click="openDialog('activate')">
        Activar servicio
      </BtnApp>
    </template>

    <div
      v-if="errorMessage"
      class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </div>

    <template v-if="row">
      <div
        v-if="status === 'draft' && !isSelectedCompanyAdmin && !isArchived"
        class="mb-6 rounded-2xl border border-indigo-100 bg-indigo-50 px-6 py-4 text-sm text-indigo-800"
        role="status"
      >
        Este servicio está en borrador. Un owner o administrador lo activa para que empiece a cobrarse.
      </div>
      <div
        v-if="status === 'cancelled' && row.cancel_reason"
        class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-sm text-red-700"
        role="status"
      >
        Cancelado el {{ formatCalendarDate(row.cancelled_at?.slice(0, 10)) }}. Motivo: {{ row.cancel_reason }}
      </div>
      <div
        v-if="chargeFailure"
        class="mb-6 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-sm text-red-700"
        role="alert"
      >
        No se pudo generar el último cargo: {{ chargeFailure }}
        Flowbit lo vuelve a intentar cada hora<template v-if="isSelectedCompanyAdmin">; corrige el servicio y usa «Generar ahora»</template>.
      </div>
      <div
        v-if="isExpiring"
        class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-800"
        role="status"
      >
        El contrato termina el {{ formatCalendarDate(row.end_date) }}.
        <template v-if="isSelectedCompanyAdmin">Usa «Renovar contrato» en el menú para extenderlo.</template>
      </div>

      <dl class="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div class="rounded-2xl bg-slate-50 px-4 py-3">
          <dt class="text-xs font-medium text-slate-500">Total por periodo</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-800 tabular-nums">{{ money(totals.total) }}</dd>
          <dd class="text-xs text-slate-500">{{ serviceBillingLabel(row.billing_period, row.billing_interval) }} · con impuestos</dd>
        </div>
        <div class="rounded-2xl bg-slate-50 px-4 py-3">
          <dt class="text-xs font-medium text-slate-500">Próximo cargo</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-800">
            {{ status === 'active' ? formatCalendarDate(row.next_charge_date) : '—' }}
          </dd>
          <dd class="text-xs text-slate-500">
            {{ status === 'active' ? 'La orden nace en borrador' : status === 'paused' ? 'En pausa: no se cobra' : 'Sin cargos programados' }}
          </dd>
        </div>
        <div class="rounded-2xl bg-slate-50 px-4 py-3">
          <dt class="text-xs font-medium text-slate-500">Fin del contrato</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-800">{{ formatCalendarDate(row.end_date) }}</dd>
          <dd class="text-xs" :class="isExpiring || daysToExpiry < 0 ? 'text-amber-700' : 'text-slate-500'">{{ expiryLabel }}</dd>
        </div>
        <div class="rounded-2xl bg-slate-50 px-4 py-3">
          <dt class="text-xs font-medium text-slate-500">Vendedor</dt>
          <dd class="mt-1 text-lg font-semibold text-slate-800 truncate">{{ personName(row.salesperson) || 'Sin vendedor' }}</dd>
          <dd class="text-xs text-slate-500">{{ row.service_type?.name ?? 'Sin tipo de servicio' }}</dd>
        </div>
      </dl>

      <p v-if="row.lead" class="-mt-4 mb-8 text-sm text-slate-500">
        Nació del lead
        <NuxtLink :to="`/admin/crm/leads/${row.lead.id}`" class="font-medium text-indigo-600 hover:underline">
          #{{ row.lead.lead_number }} · {{ row.lead.name }}
        </NuxtLink>
      </p>

      <ServiceContractForm
        v-model="formData"
        :readonly="!isEditing"
        :lock-terms="status !== 'draft'"
        :partner-options="partnerOptionsWithCurrent"
        :type-options="typeOptions"
        :salesperson-options="salespersonOptions"
        :can-assign-salesperson="isSelectedCompanyAdmin"
        :salesperson-name="personName(row.salesperson)"
      />

      <ServiceContractLinesEditor
        v-if="selectedCompanyId"
        :contract-id="row.id"
        :company-id="selectedCompanyId"
        :currency="row.currency"
        :status="status"
        :start-date="row.start_date"
        :can-edit-draft="canEdit && status === 'draft'"
        :is-admin="isSelectedCompanyAdmin && !isArchived"
        :refresh-key="linesRefreshKey"
        @loaded="lines = $event"
        @changed="loadEvents"
        @change-rate="openDialog('rate')"
      />

      <ServiceContractChargesPanel
        v-if="selectedCompanyId"
        :contract-id="row.id"
        :company-id="selectedCompanyId"
        :currency="row.currency"
        :status="status"
        :next-charge-date="row.next_charge_date"
        :end-date="row.end_date"
        :is-admin="isSelectedCompanyAdmin && !isArchived"
        :refresh-key="chargesRefreshKey"
        @changed="load"
      />

      <section class="mt-8" aria-labelledby="service-history-title">
        <h4 id="service-history-title" class="text-base font-medium text-slate-700 border-b border-slate-100 pb-2">
          Historial
        </h4>
        <p v-if="historyItems.length === 0" class="mt-4 text-sm text-slate-500">Sin movimientos todavía.</p>
        <ol v-else class="mt-4 space-y-4">
          <li v-for="item in historyItems" :key="item.id" class="flex gap-3">
            <span class="mt-1.5 h-2 w-2 flex-none rounded-full bg-indigo-400" aria-hidden="true" />
            <div class="min-w-0 text-sm">
              <p class="font-medium text-slate-800">{{ item.label }}</p>
              <p v-if="item.detail" class="text-slate-600">{{ item.detail }}</p>
              <p v-if="item.note" class="text-slate-600">«{{ item.note }}»</p>
              <p class="text-xs text-slate-500">
                {{ item.when }}<template v-if="item.actor"> · {{ item.actor }}</template>
              </p>
            </div>
          </li>
        </ol>
      </section>
    </template>

    <ServiceContractActionDialog
      v-model="dialogOpen"
      :action="dialogAction"
      :contract="row"
      :base-rate="baseRate"
      :rate-options="rateOptions"
      @done="handleActionDone"
    />
  </CardSheet>
</template>
