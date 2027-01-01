<script setup lang="ts">
/**
 * Resumen de Servicios (TRY-172): ingreso recurrente mensual, servicios por vencer y
 * cargos por revisar. Lo usan el listado de servicios y el dashboard. Las cifras las
 * calcula la base (`service_contract_summary`); aquí solo se muestran.
 */
interface Props {
  companyId: string
  /** En el dashboard lleva título y enlace, y no aparece si la empresa no usa Servicios. */
  standalone?: boolean
  /** Cambia para volver a cargar (el listado lo usa al recargar sus filas). */
  refreshKey?: number
}

const props = withDefaults(defineProps<Props>(), { standalone: false, refreshKey: 0 })

const { getSummary } = useServiceContract()
const summary = ref<ServiceContractSummary>(emptyServiceContractSummary())
const isLoaded = ref(false)
const today = localDateKey()

let requestId = 0
watch(() => [props.companyId, props.refreshKey] as const, async ([companyId]) => {
  const current = ++requestId
  const result = await getSummary(companyId)
  if (current !== requestId) return
  summary.value = result
  isLoaded.value = true
}, { immediate: true })

const isVisible = computed(() => isLoaded.value && (!props.standalone || serviceSummaryHasContent(summary.value)))

const money = (value: number, currency: string, digits = 0): string => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency || 'MXN', maximumFractionDigits: digits }).format(value)
  } catch {
    return `${value.toFixed(digits)} ${currency}`
  }
}

const mainRecurring = computed(() => summary.value.recurring[0] ?? null)
const otherRecurring = computed(() => summary.value.recurring.slice(1))

const periodLabel = (charge: ServicePendingCharge): string =>
  charge.period_start && charge.period_end
    ? `${formatCalendarDate(charge.period_start)} – ${formatCalendarDate(charge.period_end)}`
    : ''
</script>

<template>
  <section
    v-if="isVisible"
    class="rounded-2xl border border-slate-100 bg-white p-6 shadow-lg shadow-slate-200/50"
    aria-labelledby="services-overview-title"
    data-testid="services-overview"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="services-overview-title" class="text-lg font-semibold text-slate-800">
        {{ standalone ? 'Servicios' : 'Resumen' }}
      </h2>
      <NuxtLink
        v-if="standalone"
        to="/admin/services"
        class="text-sm font-semibold text-indigo-600 hover:text-indigo-800"
      >
        Ver servicios →
      </NuxtLink>
    </div>

    <dl class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div class="rounded-xl bg-slate-50 p-4">
        <dt class="text-sm text-slate-500">Ingreso recurrente mensual</dt>
        <dd class="mt-1 text-2xl font-bold tabular-nums text-slate-800" data-testid="services-mrr">
          {{ mainRecurring ? money(mainRecurring.amount, mainRecurring.currency) : money(0, 'MXN') }}
        </dd>
        <dd class="mt-1 text-xs text-slate-500">
          {{ summary.activeCount }} {{ summary.activeCount === 1 ? 'servicio activo' : 'servicios activos' }} · sin impuestos
          <template v-for="item in otherRecurring" :key="item.currency">
            <br />+ {{ money(item.amount, item.currency) }} {{ item.currency }}
          </template>
        </dd>
      </div>
      <div class="rounded-xl p-4" :class="summary.pendingCount > 0 ? 'bg-indigo-50' : 'bg-slate-50'">
        <dt class="text-sm text-slate-500">Cargos por revisar</dt>
        <dd class="mt-1 text-2xl font-bold tabular-nums text-slate-800" data-testid="services-pending-count">{{ summary.pendingCount }}</dd>
        <dd class="mt-1 text-xs text-slate-500">Órdenes en borrador que esperan confirmación</dd>
      </div>
      <div class="rounded-xl p-4" :class="summary.expiringCount > 0 ? 'bg-amber-50' : 'bg-slate-50'">
        <dt class="text-sm text-slate-500">Por vencer</dt>
        <dd class="mt-1 text-2xl font-bold tabular-nums text-slate-800" data-testid="services-expiring-count">{{ summary.expiringCount }}</dd>
        <dd class="mt-1 text-xs text-slate-500">Servicios cerca de su fecha de fin</dd>
      </div>
    </dl>

    <div
      v-if="summary.pending.length > 0 || summary.expiring.length > 0"
      class="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2"
    >
      <div v-if="summary.pending.length > 0">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-slate-400">Cargos por revisar</h3>
        <ul class="mt-2 divide-y divide-slate-100">
          <li v-for="charge in summary.pending" :key="charge.id">
            <NuxtLink
              :to="`/admin/orders/${charge.order_id}`"
              class="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition hover:bg-indigo-50/60"
            >
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-slate-800">
                  {{ charge.order_name ?? 'Orden' }} · {{ charge.partner_name ?? 'Cliente' }}
                </span>
                <span class="block truncate text-xs text-slate-500">
                  {{ charge.contract_number }} · {{ periodLabel(charge) }}
                </span>
              </span>
              <span class="shrink-0 text-sm font-semibold tabular-nums text-slate-700">
                {{ money(charge.amount_total, charge.currency, 2) }}
              </span>
            </NuxtLink>
          </li>
        </ul>
        <p v-if="summary.pendingCount > summary.pending.length" class="mt-2 px-2 text-xs text-slate-500">
          y {{ summary.pendingCount - summary.pending.length }} más, en la ficha de cada servicio.
        </p>
      </div>

      <div v-if="summary.expiring.length > 0">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-slate-400">Servicios por vencer</h3>
        <ul class="mt-2 divide-y divide-slate-100">
          <li v-for="notice in summary.expiring" :key="notice.id">
            <NuxtLink
              :to="`/admin/services/${notice.id}`"
              class="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition hover:bg-amber-50/60"
            >
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-slate-800">
                  {{ notice.contract_number }} · {{ notice.partner_name ?? 'Cliente' }}
                </span>
                <span class="block truncate text-xs text-slate-500">{{ notice.name }}</span>
              </span>
              <span class="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                {{ serviceExpiryLabel(notice.end_date, today) }}
              </span>
            </NuxtLink>
          </li>
        </ul>
        <p v-if="summary.expiringCount > summary.expiring.length" class="mt-2 px-2 text-xs text-slate-500">
          y {{ summary.expiringCount - summary.expiring.length }} más. Usa el filtro «Por vencer» del listado.
        </p>
      </div>
    </div>
  </section>
</template>
