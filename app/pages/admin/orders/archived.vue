<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Column } from '~/components/Datatable.vue'
import type { Database } from '~/types/database.types'
import type { OrderArchiveFields } from '~/types/sales.types'

definePageMeta({
  layout: 'admin'
})

/**
 * Órdenes archivadas (TRY-87). Una orden archivada no aparece en el listado,
 * el tablero ni los reportes; aquí se consulta y, si eres owner/admin, se
 * restaura. Las reglas viven en la base (`archive_order` / `unarchive_order`).
 */
type ArchivedOrderRow = Database['public']['Views']['v_orders']['Row'] & Partial<OrderArchiveFields>

const columns: Column[] = [
  {
    key: 'name',
    label: 'Orden',
    type: 'avatar',
    subtitleKey: 'partner_name'
  },
  {
    key: 'order_type',
    label: 'Tipo',
    type: 'badge',
    badgeConfig: {
      labels: { sale: 'Venta', purchase: 'Compra' }
    }
  },
  {
    key: 'order_state',
    label: 'Estado',
    type: 'badge',
    badgeConfig: {
      labels: { draft: 'Borrador', posted: 'Confirmada', cancel: 'Cancelada' }
    }
  },
  { key: 'amount_total', label: 'Total', type: 'currency', currencyKey: 'currency' },
  { key: 'order_date', label: 'Fecha', type: 'date' },
  { key: 'archived_at', label: 'Archivada', type: 'date' },
  { key: 'archived_by_name', label: 'Archivó' }
]

const authStore = useAuthStore()
const { selectedCompanyId } = storeToRefs(authStore)
const isAdmin = computed(() => authStore.isSelectedCompanyAdmin)

const { getOrdersByCompany, unarchiveOrderById } = useOrder()

const orders = ref<Record<string, unknown>[]>([])
const isLoading = ref(false)
const isRestoring = ref(false)
const notice = ref<{ tone: 'success' | 'warning'; text: string } | null>(null)

const mapRow = (raw: ArchivedOrderRow): Record<string, unknown> => ({
  id: raw.id,
  name: raw.name ?? '—',
  partner_name: raw.partner_name?.trim() || '—',
  order_type: raw.order_type,
  order_state: raw.order_state,
  amount_total: raw.amount_total ?? 0,
  currency: raw.currency ?? 'MXN',
  order_date: raw.order_date ?? '',
  archived_at: raw.archived_at ?? '',
  archived_by_name: raw.archived_by_name?.trim() || '—'
})

const loadOrders = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) {
    orders.value = []
    return
  }

  isLoading.value = true
  try {
    const list = await getOrdersByCompany(companyId, { archived: true })
    orders.value = (list as ArchivedOrderRow[]).map(mapRow)
  } finally {
    isLoading.value = false
  }
}

watch(selectedCompanyId, () => {
  notice.value = null
  void loadOrders()
}, { immediate: true })

const view = (row: Record<string, unknown>) => {
  navigateTo(`/admin/orders/${row.id as string}`)
}

const restoreRows = async (rows: Record<string, unknown>[]) => {
  if (!isAdmin.value || isRestoring.value || rows.length === 0) return

  const confirmed = window.confirm(
    rows.length === 1
      ? `¿Restaurar ${String(rows[0]?.name ?? 'la orden')}? Volverá al listado de órdenes, al tablero y a los reportes.`
      : `¿Restaurar ${rows.length} órdenes? Volverán al listado de órdenes, al tablero y a los reportes.`
  )
  if (!confirmed) return

  isRestoring.value = true
  notice.value = null
  const failures: string[] = []
  let restored = 0
  try {
    for (const row of rows) {
      const { success, errorMessage } = await unarchiveOrderById(row.id as string)
      if (success) restored += 1
      else failures.push(errorMessage ?? `No se pudo restaurar ${String(row.name ?? '')}.`)
    }
  } finally {
    isRestoring.value = false
  }

  const parts: string[] = []
  if (restored > 0) parts.push(restored === 1 ? 'Se restauró 1 orden.' : `Se restauraron ${restored} órdenes.`)
  parts.push(...failures)
  notice.value = { tone: failures.length > 0 ? 'warning' : 'success', text: parts.join('\n') }

  if (restored > 0) await loadOrders()
}
</script>

<template>
  <div class="w-full py-4">
    <div
      v-if="!selectedCompanyId"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-amber-900"
    >
      <p class="font-semibold">
        Sin empresa seleccionada
      </p>
      <p class="mt-1 text-sm text-amber-800/90">
        Elige una empresa en el panel superior para ver sus órdenes archivadas.
      </p>
    </div>

    <div v-else class="space-y-6">
      <div class="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p>
          Las órdenes archivadas no aparecen en el listado, el tablero ni los reportes
          (ventas, estado de resultados, cuentas por cobrar). El inventario no cambia.
          <span v-if="!isAdmin">Solo el owner o un admin pueden restaurarlas.</span>
        </p>
        <NuxtLink
          to="/admin/orders"
          class="shrink-0 font-medium text-indigo-600 hover:text-indigo-700"
        >
          ← Volver a órdenes
        </NuxtLink>
      </div>

      <div
        v-if="notice"
        :class="[
          'flex items-start justify-between gap-4 rounded-2xl border px-6 py-4 text-sm whitespace-pre-line',
          notice.tone === 'success'
            ? 'border-emerald-100 bg-emerald-50 text-emerald-800'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        ]"
        role="status"
      >
        <p>{{ notice.text }}</p>
        <button type="button" class="shrink-0 opacity-60 hover:opacity-100" aria-label="Cerrar aviso" @click="notice = null">
          ✕
        </button>
      </div>

      <div
        v-if="isLoading"
        class="flex justify-center rounded-2xl border border-slate-100 bg-white py-16 text-slate-500 shadow-lg shadow-slate-200/50"
      >
        Cargando órdenes archivadas…
      </div>

      <Datatable
        v-else
        title="Órdenes archivadas"
        description="Órdenes de venta y compra ocultas de las vistas y los reportes"
        :data="orders"
        :columns="columns"
        :search-keys="['name', 'partner_name', 'archived_by_name']"
        :selectable="isAdmin"
        :exportable="true"
        :creatable="false"
        export-filename="ordenes-archivadas"
      >
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-2">
            <BtnApp variant="ghost" size="sm" title="Ver orden" aria-label="Ver orden" @click="view(row)">
              <template #iconLeft>
                <svg class="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
              </template>
            </BtnApp>
            <BtnApp
              v-if="isAdmin"
              variant="ghost"
              size="sm"
              :disabled="isRestoring"
              title="Restaurar orden"
              aria-label="Restaurar orden"
              @click="restoreRows([row])"
            >
              <template #iconLeft>
                <svg class="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
                </svg>
              </template>
            </BtnApp>
          </div>
        </template>

        <template #bulkActions="{ selected }">
          <BtnApp
            v-if="isAdmin"
            variant="secondary"
            size="sm"
            :disabled="isRestoring"
            @click="restoreRows(selected)"
          >
            {{ isRestoring ? 'Restaurando…' : 'Restaurar' }}
          </BtnApp>
        </template>
      </Datatable>
    </div>
  </div>
</template>
