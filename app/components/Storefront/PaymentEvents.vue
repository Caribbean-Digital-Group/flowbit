<script setup lang="ts">
import {
  PAYMENT_EVENT_RESULTS,
  PAYMENT_EVENT_RESULT_LABELS,
  PAYMENT_EVENT_RESULT_VARIANTS,
  PAYMENT_EVENT_SOURCE_LABELS,
  WEBHOOK_STALE_DAYS,
  paymentEventReasonLabel,
  paymentEventTypeLabel,
  webhookHealth,
  type PaymentEventResult,
  type StorefrontPaymentEventRow
} from '~/utils/storefrontPaymentEvents'

/**
 * «Pagos en línea» de `/admin/storefront` (TRY-72): últimos eventos de Stripe
 * de la tienda, filtro por resultado e indicador de salud del webhook.
 * Solo owner/admin (la página no lo monta para otros roles; el RLS tampoco lo permite).
 */
interface Props {
  companyId: string
  /** Estado guardado (no el borrador del formulario) de Stripe en la tienda. */
  stripeEnabled?: boolean
  webhookSecretSet?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  stripeEnabled: false,
  webhookSecretSet: false
})

const api = useStorefrontPaymentEvent()

const events = shallowRef<StorefrontPaymentEventRow[]>([])
const lastWebhookEvent = shallowRef<StorefrontPaymentEventRow | null>(null)
const resultFilter = ref<PaymentEventResult | null>(null)
const isLoading = ref(false)

const filters: { value: PaymentEventResult | null; label: string }[] = [
  { value: null, label: 'Todos' },
  ...PAYMENT_EVENT_RESULTS.map(value => ({ value, label: PAYMENT_EVENT_RESULT_LABELS[value] }))
]

const health = computed(() => webhookHealth({
  stripeEnabled: props.stripeEnabled,
  webhookSecretSet: props.webhookSecretSet,
  lastWebhookEvent: lastWebhookEvent.value
}))

const BADGE_CLASSES = {
  primary: 'bg-indigo-100 text-indigo-700',
  success: 'bg-emerald-100 text-emerald-700',
  warning: 'bg-amber-100 text-amber-700',
  danger: 'bg-red-100 text-red-700'
} as const

const formatDateTime = (value: string | null): string =>
  value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

const formatAmount = (row: StorefrontPaymentEventRow): string => {
  if (row.amount === null) return '—'
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: row.currency || 'MXN' }).format(row.amount)
  } catch {
    return `${row.amount.toFixed(2)} ${row.currency ?? ''}`.trim()
  }
}

const loadEvents = async () => {
  if (!props.companyId) return
  isLoading.value = true
  try {
    const [rows, last] = await Promise.all([
      api.getRecent(props.companyId, { result: resultFilter.value }),
      api.getLastWebhookEvent(props.companyId)
    ])
    events.value = rows
    lastWebhookEvent.value = last
  } finally {
    isLoading.value = false
  }
}

watch(() => props.companyId, () => { void loadEvents() }, { immediate: true })
watch(resultFilter, () => { void loadEvents() })
</script>

<template>
  <section class="bg-white rounded-2xl shadow-lg shadow-slate-200/50 p-6 space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 class="text-base font-bold text-slate-800">Pagos en línea</h2>
        <p class="text-sm text-slate-500 mt-1">
          Últimos 50 eventos de Stripe que procesó tu tienda. Se conservan 90 días y nunca incluyen datos de tarjeta.
        </p>
      </div>
      <BtnApp variant="ghost" size="sm" label="Actualizar" :loading="isLoading" @click="loadEvents" />
    </div>

    <!-- Salud del webhook -->
    <div
      v-if="health === 'not_configured'"
      class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
      role="status"
    >
      <p class="font-semibold">Webhook sin configurar</p>
      <p class="mt-1">
        Stripe está activo, pero falta el signing secret del webhook. Los pagos solo se confirman cuando el cliente
        regresa a la tienda; si cierra la ventana, la orden se queda sin pagar.
      </p>
    </div>
    <div
      v-else-if="health === 'stale'"
      class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
      role="status"
    >
      <p class="font-semibold">Webhook sin eventos en {{ WEBHOOK_STALE_DAYS }} días</p>
      <p class="mt-1">
        Si en ese tiempo hubo pagos con tarjeta, revisa en Stripe → Developers → Webhooks que el endpoint use la URL
        de arriba, esté suscrito a los eventos indicados y que el signing secret coincida.
      </p>
    </div>
    <div
      v-else-if="health === 'failing'"
      class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      role="status"
    >
      <p class="font-semibold">El último evento del webhook falló</p>
      <p class="mt-1">{{ paymentEventReasonLabel(lastWebhookEvent?.reason) || 'Revisa el detalle en la tabla.' }}</p>
    </div>
    <div
      v-else-if="health === 'ok'"
      class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
      role="status"
    >
      <p class="font-semibold">Webhook funcionando</p>
      <p class="mt-1">Último evento recibido: {{ formatDateTime(lastWebhookEvent?.created_at ?? null) }}.</p>
    </div>

    <!-- Filtro por resultado -->
    <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrar por resultado">
      <button
        v-for="filter in filters"
        :key="filter.label"
        type="button"
        class="px-3 py-1.5 rounded-xl text-sm font-medium border transition-colors"
        :class="resultFilter === filter.value
          ? 'bg-indigo-600 border-indigo-600 text-white'
          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'"
        :aria-pressed="resultFilter === filter.value"
        @click="resultFilter = filter.value"
      >
        {{ filter.label }}
      </button>
    </div>

    <p v-if="!isLoading && events.length === 0" class="text-sm text-slate-500 py-6 text-center">
      {{ resultFilter
        ? 'No hay eventos con este resultado.'
        : 'Aún no hay eventos. Aparecerán aquí en cuanto Stripe confirme el primer pago de la tienda.' }}
    </p>
    <div v-else class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead>
          <tr class="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
            <th class="py-2 pr-4 font-semibold">Fecha</th>
            <th class="py-2 pr-4 font-semibold">Evento</th>
            <th class="py-2 pr-4 font-semibold">Orden</th>
            <th class="py-2 pr-4 font-semibold text-right">Monto</th>
            <th class="py-2 font-semibold">Resultado</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in events" :key="row.id" class="border-b border-slate-50 align-top">
            <td class="py-3 pr-4 whitespace-nowrap text-slate-600">{{ formatDateTime(row.created_at) }}</td>
            <td class="py-3 pr-4">
              <p class="font-medium text-slate-800">{{ paymentEventTypeLabel(row.event_type) }}</p>
              <p class="text-xs text-slate-500">{{ PAYMENT_EVENT_SOURCE_LABELS[row.source] }}</p>
              <p v-if="row.session_id" class="text-[0.7rem] text-slate-400 font-mono truncate max-w-[14rem]" :title="row.session_id">
                {{ row.session_id }}
              </p>
            </td>
            <td class="py-3 pr-4 whitespace-nowrap">
              <NuxtLink
                v-if="row.order_id"
                :to="`/admin/orders/${row.order_id}`"
                class="text-indigo-600 font-medium hover:underline"
              >
                {{ row.order_ref || 'Ver orden' }}
              </NuxtLink>
              <span v-else class="text-slate-400">—</span>
            </td>
            <td class="py-3 pr-4 whitespace-nowrap text-right text-slate-700">{{ formatAmount(row) }}</td>
            <td class="py-3">
              <span
                class="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap"
                :class="BADGE_CLASSES[PAYMENT_EVENT_RESULT_VARIANTS[row.result]]"
              >
                {{ PAYMENT_EVENT_RESULT_LABELS[row.result] }}
              </span>
              <p v-if="row.reason" class="mt-1 text-xs text-slate-500 max-w-xs">{{ paymentEventReasonLabel(row.reason) }}</p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
