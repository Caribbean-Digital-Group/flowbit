<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Column } from '~/components/Datatable.vue'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getByCompany, setActive } = useServiceType()

type ServiceTypeListRow = {
  id: string
  name: string
  description: string
  billing: string
  status: string
}

const items = ref<ServiceTypeListRow[]>([])
const isLoading = ref(false)
const showArchived = ref(false)

const columns: Column[] = [
  { key: 'name', label: 'Nombre' },
  { key: 'description', label: 'Descripción' },
  { key: 'billing', label: 'Periodicidad sugerida' },
  { key: 'status', label: 'Estado', type: 'badge', badgeConfig: { labels: { active: 'Activo', inactive: 'Archivado' } } }
]

const load = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { items.value = []; return }
  isLoading.value = true
  try {
    const rows = await getByCompany(cid, { includeArchived: showArchived.value })
    items.value = rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description ?? '—',
      billing: serviceBillingLabel(r.default_billing_period, r.default_billing_interval),
      status: r.active ? 'active' : 'inactive'
    }))
  } finally {
    isLoading.value = false
  }
}

watch([selectedCompanyId, showArchived], load, { immediate: true })

const handleCreate = () => router.push('/admin/service-types/create')
// El slot de Datatable entrega filas genéricas; solo se usan id y estado.
const handleView = (row: Record<string, unknown>) => router.push(`/admin/service-types/${String(row.id)}`)

const handleToggleArchive = async (row: Record<string, unknown>) => {
  const cid = selectedCompanyId.value
  if (!cid) return
  await setActive(String(row.id), cid, row.status === 'inactive')
  await load()
}
</script>

<template>
  <div class="space-y-4">
    <label class="inline-flex items-center gap-2 text-sm text-slate-600">
      <input v-model="showArchived" type="checkbox" class="w-4 h-4 text-indigo-600 rounded border-slate-300" />
      Mostrar archivados
    </label>

    <Datatable
      title="Tipos de servicio"
      description="Catálogo para clasificar los servicios que contratan tus clientes. Cada tipo propone una periodicidad y una tarifa al crear el servicio."
      :data="items"
      :columns="columns"
      :is-loading="isLoading"
      :creatable="!!selectedCompanyId && isSelectedCompanyAdmin"
      create-label="Nuevo tipo"
      export-filename="tipos-de-servicio"
      @create="handleCreate"
    >
      <template #actions="{ row }">
        <button
          class="text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors"
          @click="handleView(row)"
        >
          Ver
        </button>
        <button
          v-if="isSelectedCompanyAdmin"
          class="text-xs font-medium transition-colors ml-3"
          :class="row.status === 'inactive' ? 'text-emerald-600 hover:text-emerald-800' : 'text-red-500 hover:text-red-700'"
          @click="handleToggleArchive(row)"
        >
          {{ row.status === 'inactive' ? 'Restaurar' : 'Archivar' }}
        </button>
      </template>
    </Datatable>
  </div>
</template>
