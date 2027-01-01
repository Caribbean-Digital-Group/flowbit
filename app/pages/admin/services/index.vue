<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Column } from '~/components/Datatable.vue'
import type { ServiceContractView } from '~/composables/useServiceContract'
import type { ServiceContractLineRow } from '~/types/service.types'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId } = storeToRefs(authStore)
const { getByCompany, getBaseRatesByCompany } = useServiceContract()

type ServiceListRow = {
  id: string
  contract_number: string
  name: string
  partner: string
  service_type: string
  salesperson: string
  rate: number
  currency: string
  billing: string
  next_charge: string
  end_date: string
  status: string
}

const contracts = ref<ServiceContractView[]>([])
const baseRates = ref<Record<string, ServiceContractLineRow>>({})
const isLoading = ref(false)
const showArchived = ref(false)
const statusFilter = ref('')
const typeFilter = ref('')
const salespersonFilter = ref('')
const onlyExpiring = ref(false)
// Vuelve a pedir el resumen cada vez que se recarga el listado.
const summaryRefresh = ref(0)

const today = localDateKey()

const columns: Column[] = [
  { key: 'contract_number', label: 'Contrato' },
  { key: 'name', label: 'Servicio' },
  { key: 'partner', label: 'Cliente' },
  { key: 'service_type', label: 'Tipo' },
  { key: 'salesperson', label: 'Vendedor' },
  { key: 'rate', label: 'Tarifa', type: 'currency', currencyKey: 'currency', align: 'right' },
  { key: 'billing', label: 'Se cobra' },
  { key: 'next_charge', label: 'Próximo cargo' },
  { key: 'end_date', label: 'Vence' },
  {
    key: 'status',
    label: 'Estado',
    type: 'badge',
    badgeConfig: {
      labels: { ...SERVICE_CONTRACT_STATUS_LABELS, archived: 'Archivado' },
      colors: {
        draft: 'bg-indigo-100 text-indigo-700',
        active: 'bg-emerald-100 text-emerald-700',
        paused: 'bg-amber-100 text-amber-700',
        ended: 'bg-slate-100 text-slate-700',
        cancelled: 'bg-red-100 text-red-700',
        archived: 'bg-slate-100 text-slate-500'
      }
    }
  }
]

const personName = (person: { name: string; display_name: string | null } | null): string =>
  person?.display_name?.trim() || person?.name?.trim() || '—'

const statusOptions = [
  { value: '', label: 'Todos los estados' },
  ...SERVICE_CONTRACT_STATUSES.map(s => ({ value: s, label: SERVICE_CONTRACT_STATUS_LABELS[s] }))
]

/** Opciones de un filtro a partir de lo que hay en el listado. */
const optionsFrom = (
  pick: (c: ServiceContractView) => { id: string; label: string } | null,
  allLabel: string
): { value: string; label: string }[] => {
  const seen = new Map<string, string>()
  for (const contract of contracts.value) {
    const item = pick(contract)
    if (item) seen.set(item.id, item.label)
  }
  const sorted = [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))
  return [{ value: '', label: allLabel }, ...sorted]
}

const typeOptions = computed(() =>
  optionsFrom(c => (c.service_type ? { id: c.service_type.id, label: c.service_type.name } : null), 'Todos los tipos'))
const salespersonOptions = computed(() =>
  optionsFrom(c => (c.salesperson ? { id: c.salesperson.id, label: personName(c.salesperson) } : null), 'Todos los vendedores'))

const expiringCount = computed(() => contracts.value.filter(c => c.active && isServiceContractExpiring(c, today)).length)

const items = computed<ServiceListRow[]>(() =>
  contracts.value
    .filter(c => !statusFilter.value || c.status === statusFilter.value)
    .filter(c => !typeFilter.value || c.service_type_id === typeFilter.value)
    .filter(c => !salespersonFilter.value || c.salesperson_partner_id === salespersonFilter.value)
    .filter(c => !onlyExpiring.value || isServiceContractExpiring(c, today))
    .map(c => ({
      id: c.id,
      contract_number: c.contract_number,
      name: c.name,
      partner: personName(c.partner),
      service_type: c.service_type?.name ?? '—',
      salesperson: personName(c.salesperson),
      rate: Number(baseRates.value[c.id]?.unit_price ?? 0),
      currency: c.currency,
      billing: serviceBillingLabel(c.billing_period, c.billing_interval),
      next_charge: c.status === 'active' ? formatCalendarDate(c.next_charge_date) : '—',
      end_date: formatCalendarDate(c.end_date),
      status: c.active ? c.status : 'archived'
    }))
)

const load = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { contracts.value = []; baseRates.value = {}; return }
  isLoading.value = true
  try {
    const [rows, rates] = await Promise.all([
      getByCompany(cid, { includeArchived: showArchived.value }),
      getBaseRatesByCompany(cid)
    ])
    contracts.value = rows
    baseRates.value = rates
    summaryRefresh.value++
  } finally {
    isLoading.value = false
  }
}

watch([selectedCompanyId, showArchived], load, { immediate: true })

const handleCreate = () => router.push('/admin/services/create')
// El slot de Datatable entrega filas genéricas; solo se usa el id.
const handleView = (row: Record<string, unknown>) => router.push(`/admin/services/${String(row.id)}`)
</script>

<template>
  <div class="space-y-4">
    <ServiceContractOverview v-if="selectedCompanyId" :company-id="selectedCompanyId" :refresh-key="summaryRefresh" />

    <div class="flex flex-wrap items-end gap-4">
      <FormSelect
        id="services-filter-status"
        placeholder="Todos los estados"
        v-model="statusFilter"
        class="w-full sm:w-52"
        label="Estado"
        :options="statusOptions"
        :searchable="false"
        size="sm"
      />
      <FormSelect
        id="services-filter-type"
        placeholder="Todos los tipos"
        v-model="typeFilter"
        class="w-full sm:w-52"
        label="Tipo"
        :options="typeOptions"
        size="sm"
      />
      <FormSelect
        id="services-filter-salesperson"
        placeholder="Todos los vendedores"
        v-model="salespersonFilter"
        class="w-full sm:w-52"
        label="Vendedor"
        :options="salespersonOptions"
        size="sm"
      />
      <label class="inline-flex items-center gap-2 pb-2 text-sm text-slate-600">
        <input v-model="onlyExpiring" type="checkbox" class="w-4 h-4 text-indigo-600 rounded border-slate-300" />
        Por vencer<template v-if="expiringCount > 0"> ({{ expiringCount }})</template>
      </label>
      <label class="inline-flex items-center gap-2 pb-2 text-sm text-slate-600">
        <input v-model="showArchived" type="checkbox" class="w-4 h-4 text-indigo-600 rounded border-slate-300" />
        Mostrar archivados
      </label>
    </div>

    <Datatable
      title="Servicios"
      description="Contratos de tus clientes que se cobran de forma recurrente. Cada servicio tiene su tarifa, su periodicidad y su vigencia."
      :data="items"
      :columns="columns"
      :is-loading="isLoading"
      :creatable="!!selectedCompanyId"
      create-label="Nuevo servicio"
      export-filename="servicios"
      @create="handleCreate"
    >
      <template #actions="{ row }">
        <button
          class="text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors"
          @click="handleView(row)"
        >
          Ver
        </button>
      </template>
    </Datatable>
  </div>
</template>
