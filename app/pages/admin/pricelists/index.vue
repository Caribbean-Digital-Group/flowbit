<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Column } from '~/components/Datatable.vue'
import type { PricelistRow } from '~/composables/usePricelist'

definePageMeta({ layout: 'admin' })

const router = useRouter()
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getByCompany, countAssignments, archive, restore } = usePricelist()

type PricelistListRow = {
  id: string
  name: string
  code: string
  currency: string
  validity: string
  customers: number
  is_default: string
  status: string
}

const items = ref<PricelistListRow[]>([])
const isLoading = ref(false)
const showArchived = ref(false)

const columns: Column[] = [
  { key: 'name', label: 'Nombre' },
  { key: 'code', label: 'Código' },
  { key: 'currency', label: 'Moneda' },
  { key: 'validity', label: 'Vigencia' },
  { key: 'customers', label: 'Clientes' },
  { key: 'is_default', label: 'Predeterminada', type: 'badge', badgeConfig: { labels: { yes: 'Sí', no: 'No' } } },
  { key: 'status', label: 'Estado', type: 'badge', badgeConfig: { labels: { active: 'Activa', inactive: 'Archivada' } } }
]

const validityLabel = (r: PricelistRow): string => {
  if (!r.start_date && !r.end_date) return 'Siempre'
  return `${r.start_date ?? '…'} → ${r.end_date ?? '…'}`
}

const load = async () => {
  const cid = selectedCompanyId.value
  if (!cid) { items.value = []; return }
  isLoading.value = true
  try {
    const [lists, counts] = await Promise.all([
      getByCompany(cid, { includeArchived: showArchived.value }),
      countAssignments(cid)
    ])
    items.value = lists.map(r => ({
      id: r.id,
      name: r.name,
      code: r.code ?? '—',
      currency: r.currency ?? 'MXN',
      validity: validityLabel(r),
      customers: counts[r.id] ?? 0,
      is_default: r.is_default ? 'yes' : 'no',
      status: r.is_active === false ? 'inactive' : 'active'
    }))
  } finally {
    isLoading.value = false
  }
}

watch([selectedCompanyId, showArchived], load, { immediate: true })

const handleCreate = () => router.push('/admin/pricelists/create')
// El slot de Datatable entrega filas genéricas; solo se usan id y estado.
const handleView = (row: Record<string, unknown>) => router.push(`/admin/pricelists/${String(row.id)}`)

const handleToggleArchive = async (row: Record<string, unknown>) => {
  const cid = selectedCompanyId.value
  if (!cid) return
  if (row.status === 'inactive') await restore(String(row.id), cid)
  else await archive(String(row.id), cid)
  await load()
}
</script>

<template>
  <div class="space-y-4">
    <label class="inline-flex items-center gap-2 text-sm text-slate-600">
      <input v-model="showArchived" type="checkbox" class="w-4 h-4 text-indigo-600 rounded border-slate-300" />
      Mostrar archivadas
    </label>

    <Datatable
      title="Listas de precios"
      description="Precios especiales por cliente y descuentos por volumen. Al capturar una orden de venta, el precio sale de la lista del cliente o de la predeterminada."
      :data="items"
      :columns="columns"
      :is-loading="isLoading"
      :creatable="!!selectedCompanyId && isSelectedCompanyAdmin"
      create-label="Nueva lista"
      export-filename="listas-de-precios"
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
