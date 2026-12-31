<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { SalesTargetProgressRow } from '~/types/sales-target.types'
import { localDateKey } from '~/utils/dates'
import { previousBudgetMonth } from '~/utils/expenses'
import {
  SALES_TARGET_BADGES,
  SALES_TARGET_BAR_CLASSES,
  SALES_TARGET_STATUS_LABELS,
  buildSalesTargetProgress,
  parseTargetAmount
} from '~/utils/salesTargets'

definePageMeta({ layout: 'admin' })

/** Metas de venta del mes: la empresa y cada persona del equipo (TRY-126). Solo owner/admin edita (RLS). */
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { isUnavailable, getMonthProgress, saveMonth } = useSalesTarget()

const COMPANY_KEY = 'company'
const today = localDateKey()
const period = ref({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) })

const rows = ref<SalesTargetProgressRow[]>([])
/** Texto capturado por renglón. */
const draft = ref<Record<string, string>>({})
const isLoading = ref(false)
const isBusy = ref(false)
const loadFailed = ref(false)
const message = ref<{ tone: 'success' | 'error'; text: string } | null>(null)

const keyOf = (row: SalesTargetProgressRow): string => row.partner_id ?? COMPANY_KEY
const resetDraft = (): void => {
  draft.value = Object.fromEntries(rows.value.map(row => [keyOf(row), row.target > 0 ? String(row.target) : '']))
}

let requestId = 0
const load = async (): Promise<void> => {
  const current = ++requestId
  const companyId = selectedCompanyId.value
  if (!companyId) { rows.value = []; return }
  isLoading.value = true
  const result = await getMonthProgress(companyId, period.value.year, period.value.month)
  if (current !== requestId) return
  loadFailed.value = result === null && !isUnavailable.value
  rows.value = result ?? []
  resetDraft()
  isLoading.value = false
}

watch([selectedCompanyId, period], () => {
  message.value = null
  void load()
}, { immediate: true })

const canEdit = computed(() => isSelectedCompanyAdmin.value && rows.value.length > 0)
const dirtyRows = computed(() => rows.value.filter(row => parseTargetAmount(draft.value[keyOf(row)]) !== row.target))
const isDirty = computed(() => canEdit.value && dirtyRows.value.length > 0)

const items = computed(() => rows.value.map(row => ({
  key: keyOf(row),
  name: row.partner_id ? row.partner_name ?? 'Sin nombre' : 'Toda la empresa',
  isCompany: row.partner_id === null,
  target: row.target,
  sold: row.sold,
  progress: buildSalesTargetProgress(row, { ...period.value, today })
})))

const monthLabel = computed(() =>
  new Date(period.value.year, period.value.month - 1, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }))

const money = (value: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: selectedCompany.value?.currency || 'MXN' }).format(value)
const percentLabel = (value: number): string => `${Math.floor(value)} %`
const barWidth = (percent: number | null): string => `${Math.min(100, Math.max(0, percent ?? 0))}%`

const goToPreviousMonth = (): void => {
  period.value = previousBudgetMonth(period.value.year, period.value.month)
}
const goToNextMonth = (): void => {
  const { year, month } = period.value
  period.value = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
}

/** Trae al formulario las metas del mes anterior; se guardan con «Guardar». */
const copyPreviousMonth = async (): Promise<void> => {
  const companyId = selectedCompanyId.value
  if (!companyId || isBusy.value) return
  isBusy.value = true
  message.value = null
  const current = requestId
  const previous = previousBudgetMonth(period.value.year, period.value.month)
  const result = await getMonthProgress(companyId, previous.year, previous.month)
  isBusy.value = false
  if (current !== requestId) return
  if (!result) {
    message.value = { tone: 'error', text: 'No se pudieron leer las metas del mes anterior. Intenta de nuevo.' }
    return
  }
  const known = new Set(rows.value.map(keyOf))
  const source = result.filter(row => row.target > 0 && known.has(keyOf(row)))
  if (source.length === 0) {
    message.value = { tone: 'error', text: 'El mes anterior no tiene metas que copiar.' }
    return
  }
  draft.value = { ...draft.value, ...Object.fromEntries(source.map(row => [keyOf(row), String(row.target)])) }
  message.value = { tone: 'success', text: 'Metas del mes anterior copiadas. Revísalas y guarda.' }
}

const save = async (): Promise<void> => {
  const companyId = selectedCompanyId.value
  if (!companyId || isBusy.value || !isDirty.value) return
  isBusy.value = true
  message.value = null
  const saved = await saveMonth(companyId, period.value.year, period.value.month,
    dirtyRows.value.map(row => ({ partnerId: row.partner_id, amount: parseTargetAmount(draft.value[keyOf(row)]) })))
  if (saved) await load()
  isBusy.value = false
  message.value = saved
    ? { tone: 'success', text: 'Metas guardadas.' }
    : { tone: 'error', text: 'No se pudieron guardar las metas. Intenta de nuevo.' }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">Metas de venta</h1>
        <p class="mt-1 text-sm text-slate-500">
          Cuánto quieres vender cada mes y cómo vas. Lo vendido es lo cobrado menos reembolsos, con IVA.
        </p>
      </div>
      <BtnApp variant="ghost" size="sm" label="Reporte de ventas" @click="navigateTo('/admin/reports/sales')" />
    </div>

    <div v-if="isUnavailable" class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800">
      Las metas aún no están disponibles en esta instalación: falta aplicar la migración
      <code>20261230130000_create_sales_target.sql</code>.
    </div>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            aria-label="Mes anterior"
            :disabled="isDirty || isBusy"
            @click="goToPreviousMonth"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <h2 class="min-w-44 text-center text-lg font-bold text-slate-800 first-letter:uppercase">{{ monthLabel }}</h2>
          <button
            type="button"
            class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            aria-label="Mes siguiente"
            :disabled="isDirty || isBusy"
            @click="goToNextMonth"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>

        <div v-if="canEdit" class="flex flex-wrap items-center gap-3">
          <span v-if="isDirty" class="text-xs text-slate-500">Guarda o descarta para cambiar de mes.</span>
          <BtnApp variant="secondary" size="sm" label="Copiar del mes anterior" :disabled="isBusy" @click="copyPreviousMonth" />
          <BtnApp v-if="isDirty" variant="ghost" size="sm" label="Descartar" :disabled="isBusy" @click="resetDraft" />
          <BtnApp size="sm" label="Guardar" loading-text="Guardando…" :disabled="!isDirty" :loading="isBusy && isDirty" @click="save" />
        </div>
      </div>

      <p
        v-if="message"
        :role="message.tone === 'error' ? 'alert' : 'status'"
        class="rounded-2xl border px-6 py-3 text-sm"
        :class="message.tone === 'success' ? 'border-emerald-100 bg-emerald-50 text-emerald-800' : 'border-red-100 bg-red-50 text-red-700'"
      >
        {{ message.text }}
      </p>
      <p v-if="loadFailed" role="alert" class="rounded-2xl border border-red-100 bg-red-50 px-6 py-3 text-sm text-red-700">
        No se pudieron cargar las metas. Actualiza la página para intentar de nuevo.
      </p>

      <div v-if="isLoading && items.length === 0" class="py-20 text-center">
        <div class="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
        <p class="mt-3 text-sm text-slate-400">Cargando…</p>
      </div>

      <ul v-else-if="items.length > 0" class="space-y-3" :class="isLoading ? 'opacity-60' : ''">
        <li
          v-for="item in items"
          :key="item.key"
          class="rounded-2xl border bg-white p-5 shadow-lg shadow-slate-200/50"
          :class="item.isCompany ? 'border-indigo-200' : 'border-slate-100'"
        >
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="min-w-0 flex-1 basis-60">
              <div class="flex flex-wrap items-center gap-3">
                <h3 class="font-semibold text-slate-800">{{ item.name }}</h3>
                <BadgeApp :label="SALES_TARGET_STATUS_LABELS[item.progress.status]" :variant="SALES_TARGET_BADGES[item.progress.status]" />
              </div>
              <p class="mt-1 text-sm text-slate-500">
                <span class="font-semibold tabular-nums text-slate-800">{{ money(item.sold) }}</span> vendido
                <template v-if="item.target > 0"> de {{ money(item.target) }}</template>
              </p>
            </div>
            <label v-if="canEdit" class="flex items-center gap-3 text-sm text-slate-500">
              Meta
              <input
                v-model="draft[item.key]"
                type="text"
                inputmode="decimal"
                placeholder="Sin meta"
                :aria-label="`Meta de ${item.name}`"
                class="w-36 rounded-xl border px-3 py-2 text-right tabular-nums text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                :class="parseTargetAmount(draft[item.key]) !== item.target ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200'"
              >
            </label>
          </div>

          <template v-if="item.progress.percent !== null">
            <div
              class="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              :aria-label="`Avance de ${item.name}`"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="Math.min(100, Math.max(0, Math.floor(item.progress.percent)))"
            >
              <div class="h-full rounded-full" :class="SALES_TARGET_BAR_CLASSES[item.progress.status]" :style="{ width: barWidth(item.progress.percent) }" />
            </div>
            <p class="mt-2 text-sm text-slate-500">
              {{ percentLabel(item.progress.percent) }} de la meta<template v-if="item.progress.remaining > 0"> · faltan {{ money(item.progress.remaining) }}</template><template v-if="item.progress.neededPerDay !== null"> · {{ money(item.progress.neededPerDay) }} por día hábil ({{ item.progress.daysLeft }} {{ item.progress.daysLeft === 1 ? 'restante' : 'restantes' }})</template>
            </p>
          </template>
        </li>
      </ul>

      <p class="text-xs text-slate-400">
        Una venta cuenta para el vendedor de la orden, en el mes en que se cobra. Los pedidos de la tienda en línea solo suman a la empresa.
        Días hábiles: lunes a viernes, sin descontar festivos.
      </p>
    </template>
  </div>
</template>
