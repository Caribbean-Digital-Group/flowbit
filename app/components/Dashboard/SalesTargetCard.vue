<script setup lang="ts">
import type { SalesTargetProgressRow } from '~/types/sales-target.types'
import { localDateKey } from '~/utils/dates'
import { SALES_TARGET_BAR_CLASSES, SALES_TARGET_STATUS_LABELS, buildSalesTargetProgress } from '~/utils/salesTargets'

/**
 * Avance de la meta del mes en curso: la de la empresa y la propia (TRY-126).
 * Sin metas capturadas no se muestra. No depende del periodo elegido en el tablero.
 */
interface Props {
  companyId: string
  currency?: string | null
}

const props = withDefaults(defineProps<Props>(), { currency: 'MXN' })

const authStore = useAuthStore()
const { getMonthProgress } = useSalesTarget()
const rows = ref<SalesTargetProgressRow[]>([])

const today = localDateKey()
const period = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)), today }

let requestId = 0
watch(() => props.companyId, async (companyId) => {
  const current = ++requestId
  rows.value = []
  const result = await getMonthProgress(companyId, period.year, period.month)
  if (current === requestId) rows.value = result ?? []
}, { immediate: true })

const items = computed(() => rows.value
  .filter(row => row.target > 0 && (row.partner_id === null || row.partner_id === authStore.partner?.id))
  .map(row => ({
    key: row.partner_id ?? 'company',
    name: row.partner_id ? 'Tu meta' : 'Meta de la empresa',
    target: row.target,
    sold: row.sold,
    progress: buildSalesTargetProgress(row, period)
  })))

const monthName = new Date(period.year, period.month - 1, 1).toLocaleDateString('es-MX', { month: 'long' })
const money = (value: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.currency || 'MXN', maximumFractionDigits: 0 }).format(value)
</script>

<template>
  <section
    v-if="items.length > 0"
    class="rounded-2xl border border-slate-100 bg-white p-6 shadow-lg shadow-slate-200/50"
    aria-labelledby="sales-target-title"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="sales-target-title" class="text-lg font-semibold text-slate-800">Metas de venta de {{ monthName }}</h2>
      <NuxtLink to="/admin/sales-targets" class="text-sm font-semibold text-indigo-600 hover:text-indigo-800">Ver metas →</NuxtLink>
    </div>
    <div class="mt-4 grid gap-6" :class="items.length > 1 ? 'md:grid-cols-2' : ''">
      <div v-for="item in items" :key="item.key">
        <div class="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <p class="font-medium text-slate-700">{{ item.name }}</p>
          <p class="tabular-nums text-slate-500">
            <span class="font-semibold text-slate-800">{{ money(item.sold) }}</span> de {{ money(item.target) }}
          </p>
        </div>
        <div class="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            class="h-full rounded-full"
            :class="SALES_TARGET_BAR_CLASSES[item.progress.status]"
            :style="{ width: `${Math.min(100, Math.max(0, item.progress.percent ?? 0))}%` }"
          />
        </div>
        <p class="mt-2 text-sm text-slate-500">
          {{ Math.floor(item.progress.percent ?? 0) }} % · {{ SALES_TARGET_STATUS_LABELS[item.progress.status] }}<template v-if="item.progress.neededPerDay !== null"> · {{ money(item.progress.neededPerDay) }} por día hábil para llegar</template>
        </p>
      </div>
    </div>
  </section>
</template>
