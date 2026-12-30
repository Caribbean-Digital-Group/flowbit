<script setup lang="ts">
definePageMeta({
  layout: 'admin'
})

import { storeToRefs } from 'pinia'
import type { Column } from '~/components/Datatable.vue'
import type { Tables } from '~/types/database.types'

type PartnerRow = Tables<'partner'>

const columns: Column[] = [
  {
    key: 'name',
    label: 'Cliente',
    type: 'avatar',
    subtitleKey: 'email',
    avatarKey: 'avatar_url'
  },
  {
    key: 'tipo',
    label: 'Tipo',
    type: 'text'
  },
  {
    key: 'status',
    label: 'Estado',
    type: 'badge',
    badgeConfig: {
      labels: { active: 'Activo', inactive: 'Inactivo' }
    }
  },
  // Badge «Vencido» (TRY-45): saldo de ventas con días de atraso.
  { key: 'collection', label: 'Cobranza', type: 'text' },
  { key: 'employee', label: 'Empleado', type: 'text' },
  { key: 'phone', label: 'Teléfono', type: 'text' },
  { key: 'created_at', label: 'Alta', type: 'date' }
]

const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)

const { getPartnersByCompany, archivePartner } = usePartner()
const { getAll: getEmployees } = useEmployee()
const { getOverduePartnerIds } = useReceivables()

const partners = ref<Record<string, unknown>[]>([])
const isLoadingPartners = ref(false)
const showImport = ref(false)
const archiveError = ref<string | null>(null)
/** Contactos con saldo vencido: se cargan aparte para no frenar el listado. */
const overdueIds = ref<Set<string>>(new Set())
let overdueSeq = 0

function mapPartnerToTableRow(raw: PartnerRow, employeeIds: Set<string>): Record<string, unknown> {
  const displayName = raw.display_name?.trim() || raw.name
  return {
    id: raw.id,
    name: displayName,
    email: raw.email ?? '',
    avatar_url: raw.avatar_url ?? '',
    tipo: raw.company_type === 'company' ? 'Empresa' : 'Persona',
    status: raw.active === false ? 'inactive' : 'active',
    collection: '',
    employee: employeeIds.has(raw.id) ? 'Sí' : '—',
    phone: raw.phone?.trim() ? raw.phone : '—',
    created_at: raw.created_at ?? ''
  }
}

const loadPartners = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) {
    partners.value = []
    return
  }

  void loadOverdue(companyId)
  isLoadingPartners.value = true
  try {
    const [list, employees] = await Promise.all([
      getPartnersByCompany(companyId),
      getEmployees(companyId)
    ])
    const employeeIds = new Set(employees.map(e => e.partner_id))
    partners.value = list.map(row => mapPartnerToTableRow(row, employeeIds))
  } finally {
    isLoadingPartners.value = false
  }
}

/**
 * Una sola llamada a `get_aging_report` por empresa: no se consulta contacto
 * por contacto. Si falla, simplemente no se muestra el badge.
 */
const loadOverdue = async (companyId: string) => {
  const seq = ++overdueSeq
  overdueIds.value = new Set()
  const ids = await getOverduePartnerIds(companyId)
  if (seq === overdueSeq && companyId === selectedCompanyId.value) overdueIds.value = ids
}

/** Filas con el badge aplicado (también llega a la exportación CSV). */
const tableRows = computed(() =>
  overdueIds.value.size === 0
    ? partners.value
    : partners.value.map(row =>
        overdueIds.value.has(row.id as string) ? { ...row, collection: 'Vencido' } : row
      )
)

watch(
  selectedCompanyId,
  () => {
    loadPartners()
  },
  { immediate: true }
)

const edit = (row: Record<string, unknown>) => {
  navigateTo(`/admin/partners/${row.id as string}`)
}

const remove = async (row: Record<string, unknown>) => {
  await archiveMany([row])
}

/** Archiva las filas y avisa si alguna no se pudo (por ejemplo, sin permisos). */
const archiveMany = async (selected: Record<string, unknown>[]) => {
  archiveError.value = null
  const failed: string[] = []
  for (const row of selected) {
    const ok = await archivePartner(row.id as string)
    if (!ok) failed.push(row.name as string)
  }
  if (failed.length > 0) {
    archiveError.value = `No se pudo archivar: ${failed.join(', ')}. Solo un owner o admin de la empresa puede hacerlo.`
  }
  await loadPartners()
}

const createPartner = () => {
  navigateTo('/admin/partners/create')
}
</script>
<template>
  <div class="w-full py-4">
    <div
      v-if="archiveError"
      class="mb-4 rounded-2xl border border-red-100 bg-red-50 px-6 py-4 text-sm text-red-700"
      role="alert"
    >
      {{ archiveError }}
    </div>

    <div
      v-if="!selectedCompanyId"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-amber-900"
    >
      <p class="font-semibold">
        Sin empresa seleccionada
      </p>
      <p class="mt-1 text-sm text-amber-800/90">
        Elige una empresa en el selector del panel superior para ver sus socios y clientes.
      </p>
    </div>

    <div
      v-else-if="isLoadingPartners"
      class="flex justify-center rounded-2xl border border-slate-100 bg-white py-16 text-slate-500 shadow-lg shadow-slate-200/50"
    >
      Cargando socios…
    </div>

    <Datatable
      v-else
      title="Contactos"
      description="Socios vinculados a la empresa seleccionada"
      :data="tableRows"
      :columns="columns"
      :search-keys="['name', 'email', 'phone', 'tipo', 'collection']"
      :selectable="true"
      :exportable="true"
      :creatable="true"
      create-label="Nuevo Contacto"
      export-filename="contactos"
      empty-title="Sin contactos"
      empty-message="No hay contactos asociados a esta empresa o aún no se han registrado."
      @create="createPartner"
    >
      <template v-if="isSelectedCompanyAdmin" #headerActions>
        <BtnApp variant="secondary" size="sm" @click="showImport = true">
          Importar CSV
        </BtnApp>
        <BtnApp variant="secondary" size="sm" @click="navigateTo('/admin/partners/duplicates')">
          Buscar duplicados
        </BtnApp>
      </template>

      <template #cell-collection="{ row }">
        <NuxtLink
          v-if="row.collection"
          :to="`/admin/reports/receivables/${row.id as string}`"
          class="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
          title="Ver estado de cuenta"
          @click.stop
        >
          <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Vencido
        </NuxtLink>
        <span v-else class="text-slate-300">—</span>
      </template>

      <!-- Acciones personalizadas por fila -->
      <template #actions="{ row }">
        <div class="flex items-center justify-center gap-2">
          <BtnApp variant="ghost" size="sm" @click="edit(row)">
            <template #iconLeft>
              <svg class="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </template>
          </BtnApp>
          <BtnApp variant="ghost" size="sm" @click="remove(row)">
            <template #iconLeft>
              <svg class="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </template>
          </BtnApp>
        </div>
      </template>

      <!-- Acciones en lote -->
      <template #bulkActions="{ selected }">
        <BtnDelete @click="archiveMany(selected)" />
      </template>
    </Datatable>

    <PartnerImportModal
      v-model="showImport"
      :company-id="selectedCompanyId"
      @imported="loadPartners"
    />
  </div>
</template>
