<script setup lang="ts">
import { groupCollectionsByOrder, NO_SELLER_LABEL, type SellerOrderRow, type SellerSalesRow } from '~/utils/salesBySeller'

/**
 * «Por vendedor» del reporte de ventas (TRY-162). Al elegir a una persona muestra las órdenes que
 * forman su total. Un miembro solo recibe su propio renglón.
 */
interface Props {
  companyId: string
  from: string
  to: string
  currency: string
  rows: SellerSalesRow[]
  /** Owner/admin ve a todo el equipo. */
  canSeeAll?: boolean
  /** No se pudo calcular el desglose. */
  failed?: boolean
}

const props = withDefaults(defineProps<Props>(), { canSeeAll: false, failed: false })

const { getRevenueLedger } = useSalesReport()

const keyOf = (row: SellerSalesRow): string => row.partner_id ?? 'none'
const openKey = ref<string | null>(null)
const orders = shallowRef<SellerOrderRow[]>([])
const isLoadingOrders = ref(false)

const openRow = computed(() => props.rows.find(row => keyOf(row) === openKey.value) ?? null)
const nameOf = (row: SellerSalesRow): string => row.partner_name ?? NO_SELLER_LABEL

const money = (value: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.currency }).format(value)
const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })

watch(() => props.rows, () => { openKey.value = null })

const toggle = async (row: SellerSalesRow) => {
  const key = keyOf(row)
  if (openKey.value === key) { openKey.value = null; return }
  openKey.value = key
  orders.value = []
  isLoadingOrders.value = true
  const ledger = await getRevenueLedger(props.companyId, props.from, props.to, { sellerId: row.partner_id, sameCutoffAsKpis: true })
  // Si ya se eligió a otra persona u otro periodo, esta respuesta no aplica.
  if (openKey.value !== key) return
  orders.value = groupCollectionsByOrder(ledger)
  isLoadingOrders.value = false
}
</script>

<template>
  <section
    class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg shadow-slate-200/50"
    aria-labelledby="sales-by-seller-title"
  >
    <h2 id="sales-by-seller-title" class="px-5 pt-4 text-sm font-bold text-slate-800">Por vendedor</h2>
    <p class="px-5 text-xs text-slate-500">
      {{ canSeeAll ? 'Cobrado neto con IVA, como en las metas. Elige a una persona para ver sus órdenes.' : 'Solo ves lo que cobraste tú. Elige tu nombre para ver tus órdenes.' }}
    </p>
    <table class="mt-3 w-full text-sm">
      <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
        <tr>
          <th class="px-5 py-2 text-left">Vendedor</th>
          <th class="px-3 py-2 text-right">Cobrado</th>
          <th class="px-3 py-2 text-right">Sin IVA</th>
          <th class="px-5 py-2 text-right">Órdenes</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="failed || rows.length === 0">
          <td colspan="4" class="px-5 py-6 text-center text-slate-400">
            {{ failed ? 'No se pudo calcular el desglose por vendedor.' : 'Sin cobros en el periodo.' }}
          </td>
        </tr>
        <tr v-for="row in rows" :key="keyOf(row)" class="border-t border-slate-100" :class="openKey === keyOf(row) ? 'bg-indigo-50/50' : ''">
          <td class="px-5 py-2">
            <button
              type="button"
              class="text-left font-medium text-indigo-600 hover:underline"
              :aria-expanded="openKey === keyOf(row)"
              @click="toggle(row)"
            >
              {{ nameOf(row) }}
            </button>
          </td>
          <td class="px-3 py-2 text-right tabular-nums">{{ money(row.net_collected) }}</td>
          <td class="px-3 py-2 text-right tabular-nums">{{ money(row.net_revenue) }}</td>
          <td class="px-5 py-2 text-right tabular-nums">{{ row.orders }}</td>
        </tr>
      </tbody>
    </table>

    <div v-if="openRow" class="border-t border-slate-200 px-5 py-4">
      <h3 class="text-sm font-semibold text-slate-700">Órdenes de {{ nameOf(openRow) }}</h3>
      <p v-if="isLoadingOrders" class="mt-2 text-sm text-slate-500" role="status">Cargando órdenes…</p>
      <p v-else-if="orders.length === 0" class="mt-2 text-sm text-slate-500">No se pudieron cargar las órdenes.</p>
      <ul v-else class="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
        <li v-for="order in orders" :key="order.order_id" class="flex items-center justify-between gap-3 py-2 text-sm">
          <span class="min-w-0">
            <NuxtLink :to="`/admin/orders/${order.order_id}`" class="font-medium text-indigo-600 hover:underline">{{ order.order_name }}</NuxtLink>
            <span class="ml-2 text-xs text-slate-500">último cobro {{ dateFormat.format(new Date(order.last_at)) }}</span>
          </span>
          <span class="tabular-nums text-slate-800">{{ money(order.net_collected) }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>
