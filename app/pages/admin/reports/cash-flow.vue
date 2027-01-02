<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { downloadCsv, type CsvCell } from '~/utils/csv'
import { localDateKey } from '~/utils/dates'
import {
  CASH_FLOW_KIND_LABELS,
  DEFAULT_FORECAST_WEEKS,
  buildCashFlowForecast,
  cashFlowDirection,
  isCashFlowEstimate,
  parseStartingBalance,
  type CashFlowItem
} from '~/utils/cashFlow'

definePageMeta({ layout: 'admin' })

/**
 * Flujo de efectivo proyectado (TRY-125): cobros y pagos esperados por semana
 * con saldo acumulado. Toda la lógica vive en `app/utils/cashFlow.ts`; esta
 * vista solo carga las fuentes (`useCashFlow`) y presenta. El saldo inicial
 * lo escribe el usuario y se recuerda solo en este navegador.
 */
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getSources } = useCashFlow()

const weekOptions = [4, 8, DEFAULT_FORECAST_WEEKS, 26]
const weeks = ref(DEFAULT_FORECAST_WEEKS)
/** Los cargos de servicios siempre se ven; esto decide si cuentan en el saldo (TRY-174). */
const includeEstimates = ref(true)
const startingBalanceInput = ref<string | number>('')
const items = ref<CashFlowItem[]>([])
const warnings = ref<string[]>([])
const isLoading = ref(false)
const hasLoaded = ref(false)
const expandedWeek = ref<string | null>(null)
const today = ref(localDateKey())

const currency = computed(() => selectedCompany.value?.currency || 'MXN')

// El saldo inicial se recuerda por empresa en este navegador (comodidad, no dato de negocio).
const balanceStorageKey = (companyId: string) => `flowbit:cash-flow-balance:${companyId}`

const restoreBalance = (companyId: string | null) => {
  if (!companyId || !import.meta.client) return
  try {
    startingBalanceInput.value = localStorage.getItem(balanceStorageKey(companyId)) ?? ''
  } catch {
    startingBalanceInput.value = ''
  }
}

watch(startingBalanceInput, (value) => {
  const companyId = selectedCompanyId.value
  if (!companyId || !import.meta.client) return
  try {
    const text = String(value).trim()
    if (text) localStorage.setItem(balanceStorageKey(companyId), text)
    else localStorage.removeItem(balanceStorageKey(companyId))
  } catch {
    // Almacenamiento bloqueado: el saldo solo vive en la vista.
  }
})

let requestId = 0

const load = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId || !isSelectedCompanyAdmin.value) return
  const current = ++requestId
  isLoading.value = true
  today.value = localDateKey()
  try {
    const sources = await getSources(companyId, currency.value)
    if (current !== requestId) return
    items.value = sources.items
    warnings.value = sources.warnings
    hasLoaded.value = true
  } finally {
    if (current === requestId) isLoading.value = false
  }
}

watch(selectedCompanyId, (companyId) => {
  restoreBalance(companyId)
  items.value = []
  hasLoaded.value = false
  expandedWeek.value = null
  void load()
}, { immediate: true })

watch(isSelectedCompanyAdmin, (isAdmin) => { if (isAdmin && !hasLoaded.value) void load() })

const startingBalance = computed(() => parseStartingBalance(startingBalanceInput.value))

const buildForecast = (withEstimates: boolean) => buildCashFlowForecast({
  today: today.value,
  startingBalance: startingBalance.value,
  items: items.value,
  weeks: weeks.value,
  includeEstimates: withEstimates
})

const forecast = computed(() => buildForecast(includeEstimates.value))

const hasEstimates = computed(() => items.value.some(item => isCashFlowEstimate(item.kind)))

const money = (value: number | null | undefined): string => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency.value }).format(Number(value ?? 0))
  } catch {
    return Number(value ?? 0).toFixed(2)
  }
}

const shortDate = (value: string): string => {
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return value
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d))
}

const weekLabel = (start: string, end: string): string => `${shortDate(start)} – ${shortDate(end)}`

const cards = computed(() => {
  const f = forecast.value
  return [
    { key: 'start', label: 'Saldo inicial', value: money(f.startingBalance), hint: 'Lo que tienes hoy en bancos y caja', tone: 'text-slate-800' },
    { key: 'in', label: 'Entradas esperadas', value: money(f.totals.inflows), hint: f.totals.estimated
      ? `Más ${money(f.totals.estimated)} estimados de servicios`
      : `Cobros de ventas en ${f.weeks.length} semanas`, tone: 'text-emerald-600' },
    { key: 'out', label: 'Salidas esperadas', value: money(f.totals.outflows), hint: 'Proveedores, gastos aprobados y nómina', tone: 'text-rose-600' },
    { key: 'end', label: 'Saldo estimado al final', value: money(f.totals.closing), hint: `Punto más bajo: ${money(f.lowestClosing)}`, tone: f.totals.closing < 0 ? 'text-rose-600' : 'text-emerald-600' }
  ]
})

const negativeWeekLabel = (start: string | null): string | null => {
  const week = forecast.value.weeks.find(w => w.start === start)
  return week ? weekLabel(week.start, week.end) : null
}

const firstNegativeLabel = computed(() => negativeWeekLabel(forecast.value.firstNegativeWeek))

/** El saldo solo se sostiene si se confirman y cobran los servicios estimados. */
const estimateDependentLabel = computed(() =>
  includeEstimates.value && hasEstimates.value && !firstNegativeLabel.value
    ? negativeWeekLabel(buildForecast(false).firstNegativeWeek)
    : null
)

const hasAnyItem = computed(() => items.value.length > 0)

const toggleWeek = (start: string) => {
  expandedWeek.value = expandedWeek.value === start ? null : start
}

const signedAmount = (item: CashFlowItem): string =>
  `${cashFlowDirection(item.kind) === 'in' ? '+' : '−'}${money(item.amount)}`

const amountTone = (item: CashFlowItem): string =>
  isCashFlowEstimate(item.kind) ? 'text-indigo-600' : cashFlowDirection(item.kind) === 'in' ? 'text-emerald-700' : 'text-rose-600'

const exportCsv = () => {
  const f = forecast.value
  const header = ['Semana (lunes)', 'Semana (domingo)', 'Saldo inicial', 'Entradas', 'Servicios (estimado)', 'Salidas', 'Neto', 'Saldo final']
  const body: CsvCell[][] = f.weeks.map(w => [w.start, w.end, w.opening, w.inflows, w.estimated, w.outflows, w.net, w.closing])
  body.push(['Vencido (fuera de las semanas)', '', '', f.overdue.inflows, '', f.overdue.outflows, '', ''])
  body.push(['Después del horizonte', '', '', f.later.inflows, '', f.later.outflows, '', ''])
  if (f.unconfirmed.amount) {
    body.push(['Servicios sin confirmar (fuera de las semanas)', '', '', '', f.unconfirmed.amount, '', '', ''])
  }
  downloadCsv(`flujo-de-efectivo-${f.today}`, header, body)
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">Flujo de efectivo proyectado</h1>
        <p class="mt-1 text-sm text-slate-500">
          Cobros y pagos esperados por semana, a partir de lo que ya está registrado, con el saldo que te quedaría.
        </p>
      </div>
      <div class="flex gap-3">
        <BtnApp variant="ghost" size="sm" label="Cuentas por cobrar" @click="navigateTo('/admin/reports/receivables')" />
        <BtnApp variant="secondary" size="sm" :disabled="!hasLoaded" label="Exportar CSV" @click="exportCsv" />
      </div>
    </div>

    <div
      v-if="!isSelectedCompanyAdmin"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800"
    >
      Solo el owner y los administradores de la empresa pueden ver el flujo de efectivo.
    </div>

    <template v-else>
      <!-- Parámetros -->
      <div class="rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
        <div class="flex flex-wrap items-end gap-4">
          <div class="w-full sm:w-64">
            <FormInput
              v-model="startingBalanceInput"
              label="Saldo inicial (bancos + caja)"
              placeholder="Ej. 85,000"
              size="sm"
            />
          </div>
          <div>
            <p class="mb-2 text-base font-medium text-slate-700">Horizonte</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="option in weekOptions"
                :key="option"
                type="button"
                class="rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors"
                :class="weeks === option
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'"
                @click="weeks = option"
              >
                {{ option }} semanas
              </button>
            </div>
          </div>
          <BtnApp variant="ghost" size="sm" label="Actualizar" :disabled="isLoading" @click="load" />
        </div>
        <label v-if="hasEstimates" class="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input v-model="includeEstimates" type="checkbox" class="h-4 w-4 rounded border-slate-300 accent-indigo-600">
          Sumar al saldo los cargos estimados de servicios
        </label>
        <p class="mt-3 text-xs text-slate-400">
          El saldo inicial no se guarda en Flowbit: solo se recuerda en este navegador.
        </p>
      </div>

      <div
        v-for="warning in warnings"
        :key="warning"
        class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800"
      >
        {{ warning }} La proyección sigue con el resto de la información.
      </div>

      <div v-if="isLoading && !hasLoaded" class="py-20 text-center">
        <div class="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
        <p class="mt-3 text-sm text-slate-400">Calculando…</p>
      </div>

      <template v-if="hasLoaded">
        <div
          v-if="firstNegativeLabel"
          class="rounded-2xl border border-rose-100 bg-rose-50 px-6 py-4 text-sm text-rose-700"
        >
          <span class="font-semibold">El saldo queda en rojo la semana del {{ firstNegativeLabel }}.</span>
          Adelanta cobros, negocia el plazo con algún proveedor o pospone gastos aprobados.
        </div>

        <div
          v-if="estimateDependentLabel"
          class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800"
        >
          <span class="font-semibold">El saldo depende de tus servicios.</span>
          Sin sus cargos estimados, quedaría en rojo la semana del {{ estimateDependentLabel }}. Confirma sus órdenes a tiempo.
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" :class="isLoading ? 'opacity-60' : ''">
          <div
            v-for="card in cards"
            :key="card.key"
            class="rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50"
          >
            <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{{ card.label }}</p>
            <p class="mt-1 text-xl font-bold tabular-nums" :class="card.tone">{{ card.value }}</p>
            <p class="mt-1 text-xs text-slate-400">{{ card.hint }}</p>
          </div>
        </div>

        <!-- Semanas -->
        <section class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg shadow-slate-200/50">
          <h2 class="px-5 pt-4 text-sm font-bold text-slate-800">Semana por semana</h2>
          <p class="px-5 text-xs text-slate-500">De lunes a domingo. Pulsa una semana para ver qué entra y qué sale.</p>
          <div class="mt-3 overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th class="px-5 py-2 text-left">Semana</th>
                  <th class="px-3 py-2 text-right">Saldo inicial</th>
                  <th class="px-3 py-2 text-right">Entradas</th>
                  <th v-if="hasEstimates" class="px-3 py-2 text-right">Servicios (estimado)</th>
                  <th class="px-3 py-2 text-right">Salidas</th>
                  <th class="px-5 py-2 text-right">Saldo final</th>
                </tr>
              </thead>
              <tbody>
                <template v-for="week in forecast.weeks" :key="week.start">
                  <tr
                    class="cursor-pointer border-t border-slate-100 hover:bg-slate-50"
                    :class="week.closing < 0 ? 'bg-rose-50/60' : ''"
                    :aria-expanded="expandedWeek === week.start"
                    @click="toggleWeek(week.start)"
                  >
                    <td class="px-5 py-2 text-slate-700">
                      <span class="mr-1 inline-block w-3 text-slate-400">{{ expandedWeek === week.start ? '▾' : '▸' }}</span>
                      {{ weekLabel(week.start, week.end) }}
                      <span v-if="week.items.length" class="ml-1 text-xs text-slate-400">({{ week.items.length }})</span>
                    </td>
                    <td class="px-3 py-2 text-right tabular-nums text-slate-500">{{ money(week.opening) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums text-emerald-700">{{ week.inflows ? money(week.inflows) : '—' }}</td>
                    <td
                      v-if="hasEstimates"
                      class="px-3 py-2 text-right tabular-nums"
                      :class="includeEstimates ? 'text-indigo-600' : 'text-slate-400'"
                    >
                      {{ week.estimated ? money(week.estimated) : '—' }}
                    </td>
                    <td class="px-3 py-2 text-right tabular-nums text-rose-600">{{ week.outflows ? money(week.outflows) : '—' }}</td>
                    <td class="px-5 py-2 text-right font-semibold tabular-nums" :class="week.closing < 0 ? 'text-rose-600' : 'text-slate-800'">
                      {{ money(week.closing) }}
                    </td>
                  </tr>
                  <tr v-if="expandedWeek === week.start" class="border-t border-slate-100 bg-slate-50/60">
                    <td :colspan="hasEstimates ? 6 : 5" class="px-5 py-3">
                      <p v-if="week.items.length === 0" class="text-xs text-slate-400">Sin cobros ni pagos esperados esta semana.</p>
                      <ul v-else class="divide-y divide-slate-100">
                        <li v-for="item in week.items" :key="`${item.kind}-${item.id}`" class="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <div class="min-w-0">
                            <NuxtLink :to="item.href" class="font-medium text-indigo-600 hover:underline">{{ item.label }}</NuxtLink>
                            <span class="ml-2 text-xs text-slate-500">
                              {{ CASH_FLOW_KIND_LABELS[item.kind] }}<template v-if="item.counterparty"> · {{ item.counterparty }}</template> · {{ shortDate(item.date) }}
                            </span>
                          </div>
                          <span class="font-semibold tabular-nums" :class="amountTone(item)">{{ signedAmount(item) }}</span>
                        </li>
                      </ul>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </section>

        <section
          v-if="forecast.unconfirmed.items.length"
          class="rounded-2xl border border-slate-100 bg-white p-5 shadow-lg shadow-slate-200/50"
        >
          <h2 class="text-sm font-bold text-slate-800">Cargos de servicios sin confirmar</h2>
          <p class="mt-1 text-xs text-slate-500">
            Su fecha ya pasó y la orden no se ha confirmado, así que el cliente aún no la debe. No se suman a las semanas:
            confírmalas para cobrarlas.
          </p>
          <p class="mt-3 font-semibold tabular-nums text-indigo-600">{{ money(forecast.unconfirmed.amount) }}</p>
          <ul class="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto text-sm">
            <li v-for="item in forecast.unconfirmed.items" :key="item.id" class="flex items-center justify-between gap-2 py-1.5">
              <div class="min-w-0">
                <NuxtLink :to="item.href" class="font-medium text-indigo-600 hover:underline">{{ item.label }}</NuxtLink>
                <span class="ml-2 text-xs text-slate-500">
                  <template v-if="item.counterparty">{{ item.counterparty }} · </template>{{ shortDate(item.date) }}
                </span>
              </div>
              <span class="font-semibold tabular-nums" :class="amountTone(item)">{{ money(item.amount) }}</span>
            </li>
          </ul>
        </section>

        <!-- Vencido y después -->
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section class="rounded-2xl border border-slate-100 bg-white p-5 shadow-lg shadow-slate-200/50">
            <h2 class="text-sm font-bold text-slate-800">Vencido, sin fecha cierta</h2>
            <p class="mt-1 text-xs text-slate-500">
              Venció antes de hoy y sigue abierto. No se suma a las semanas: no sabes cuándo entrará o saldrá.
            </p>
            <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt class="text-xs text-slate-500">Por cobrar vencido</dt>
                <dd class="font-semibold tabular-nums text-emerald-700">{{ money(forecast.overdue.inflows) }}</dd>
              </div>
              <div>
                <dt class="text-xs text-slate-500">Por pagar vencido</dt>
                <dd class="font-semibold tabular-nums text-rose-600">{{ money(forecast.overdue.outflows) }}</dd>
              </div>
            </dl>
            <ul v-if="forecast.overdue.items.length" class="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto text-sm">
              <li v-for="item in forecast.overdue.items" :key="`${item.kind}-${item.id}`" class="flex items-center justify-between gap-2 py-1.5">
                <div class="min-w-0">
                  <NuxtLink :to="item.href" class="font-medium text-indigo-600 hover:underline">{{ item.label }}</NuxtLink>
                  <span class="ml-2 text-xs text-slate-500">
                    {{ CASH_FLOW_KIND_LABELS[item.kind] }}<template v-if="item.counterparty"> · {{ item.counterparty }}</template> · venció {{ shortDate(item.date) }}
                  </span>
                </div>
                <span class="font-semibold tabular-nums" :class="amountTone(item)">{{ signedAmount(item) }}</span>
              </li>
            </ul>
          </section>

          <section class="rounded-2xl border border-slate-100 bg-white p-5 shadow-lg shadow-slate-200/50">
            <h2 class="text-sm font-bold text-slate-800">Después de {{ forecast.weeks.length }} semanas</h2>
            <p class="mt-1 text-xs text-slate-500">Cobros y pagos con fecha posterior al horizonte elegido, sin contar cargos futuros de servicios.</p>
            <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt class="text-xs text-slate-500">Entradas</dt>
                <dd class="font-semibold tabular-nums text-emerald-700">{{ money(forecast.later.inflows) }}</dd>
              </div>
              <div>
                <dt class="text-xs text-slate-500">Salidas</dt>
                <dd class="font-semibold tabular-nums text-rose-600">{{ money(forecast.later.outflows) }}</dd>
              </div>
            </dl>
            <p class="mt-3 text-xs text-slate-400">{{ forecast.later.items.length }} partidas. Amplía el horizonte para verlas por semana.</p>
          </section>
        </div>

        <p v-if="!hasAnyItem" class="text-center text-sm text-slate-400">
          No hay cobros ni pagos pendientes registrados. Confirma órdenes con fecha de vencimiento o aprueba gastos para verlos aquí.
        </p>

        <p class="text-xs text-slate-400">
          Entradas: saldo por cobrar de ventas confirmadas en su vencimiento. Salidas: saldo por pagar de compras confirmadas,
          gastos aprobados sin pagar (con IVA) y nóminas calculadas o aprobadas sin pagar (neto). Estimado: próximos cargos
          de servicios activos, con impuestos, en la fecha en que vencería su orden. Las cuotas patronales y los
          gastos aún no capturados no se incluyen. Importes en {{ currency }}.
        </p>
      </template>
    </template>
  </div>
</template>
