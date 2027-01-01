<script setup lang="ts">
/**
 * Cargos de un servicio (TRY-170): un renglón por periodo cobrado, con la orden de venta que lo cobra.
 *
 * - La base genera cada orden en borrador el día que inicia el periodo. Aquí solo se leen.
 * - Owner/admin adelantan el cargo pendiente con «Generar ahora» y rehacen con «Regenerar» el de
 *   una orden cancelada o borrada.
 * - Debajo se listan las órdenes que alguien ligó a mano al servicio (instalación, un extra).
 * La base vuelve a validar cada regla; aquí solo se decide qué se ofrece.
 */
import type { ServiceContractChargeView, ServiceOrderSummary } from '~/composables/useServiceContract'
import type { ServiceContractStatus } from '~/types/service.types'

interface Props {
  contractId: string
  companyId: string
  currency: string
  status: ServiceContractStatus
  /** Próximo corte del servicio; `null` si no hay cargos programados. */
  nextChargeDate?: string | null
  endDate: string
  isAdmin?: boolean
  /** Cambia para volver a leer los cargos (por ejemplo, tras activar o renovar). */
  refreshKey?: number
}

const props = withDefaults(defineProps<Props>(), { nextChargeDate: null, isAdmin: false, refreshKey: 0 })

const emit = defineEmits<{
  /** Se generó o regeneró un cargo: la ficha vuelve a leer el servicio y su historial. */
  'changed': []
}>()

const { getCharges, getOrders, generateCharges, regenerateCharge } = useServiceContract()

const charges = ref<ServiceContractChargeView[]>([])
const orders = ref<ServiceOrderSummary[]>([])
const isLoading = ref(false)
const isWorking = ref(false)
const errorMessage = ref<string | null>(null)
const notice = ref<string | null>(null)

const today = localDateKey()

const money = (amount: number | null): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.currency || 'MXN' }).format(Number(amount) || 0)

const hasDue = computed(() => hasServiceChargeDue(
  { status: props.status, next_charge_date: props.nextChargeDate, end_date: props.endDate },
  today
))
const canGenerate = computed(() => props.isAdmin && hasDue.value)

const rows = computed(() => charges.value.map(charge => ({
  charge,
  progress: serviceChargeProgress(charge.status, charge.order),
  canRegenerate: props.isAdmin && charge.status === 'cancelled' && props.status !== 'cancelled' && props.status !== 'draft'
})))

/** Órdenes ligadas a mano: las del servicio que no son la orden de ningún cargo. */
const manualOrders = computed(() => {
  const chargeOrderIds = new Set(charges.value.map(charge => charge.order_id).filter(Boolean))
  return orders.value.filter(order => !chargeOrderIds.has(order.id))
})

const pendingReview = computed(() => rows.value.filter(row => row.progress.label === 'Por revisar').length)

const load = async () => {
  if (!props.contractId || !props.companyId) return
  isLoading.value = true
  try {
    const [foundCharges, foundOrders] = await Promise.all([
      getCharges(props.contractId),
      getOrders(props.contractId, props.companyId)
    ])
    charges.value = foundCharges
    orders.value = foundOrders
  } finally {
    isLoading.value = false
  }
}

watch(() => [props.contractId, props.companyId, props.refreshKey], () => { void load() }, { immediate: true })

const handleGenerate = async () => {
  if (isWorking.value) return
  errorMessage.value = null
  notice.value = null
  isWorking.value = true
  try {
    const { result, error } = await generateCharges(props.contractId)
    if (!result) { errorMessage.value = error; return }
    notice.value = result.generated === 0
      ? 'No había cargos pendientes.'
      : result.generated === 1
        ? 'Se generó 1 orden en borrador. Revísala y confírmala para cobrarla.'
        : `Se generaron ${result.generated} órdenes en borrador. Revísalas y confírmalas para cobrarlas.`
    await load()
    emit('changed')
  } finally {
    isWorking.value = false
  }
}

const handleRegenerate = async (chargeId: string) => {
  if (isWorking.value) return
  errorMessage.value = null
  notice.value = null
  isWorking.value = true
  try {
    const problem = await regenerateCharge(chargeId)
    if (problem) { errorMessage.value = problem; return }
    notice.value = 'Se creó una orden nueva en borrador para ese periodo.'
    await load()
    emit('changed')
  } finally {
    isWorking.value = false
  }
}
</script>

<template>
  <section class="mt-8" aria-labelledby="service-charges-title">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2">
      <h4 id="service-charges-title" class="text-base font-medium text-slate-700">
        Cargos por periodo
      </h4>
      <BtnApp v-if="canGenerate" variant="primary" size="sm" :disabled="isWorking" @click="handleGenerate">
        Generar ahora
      </BtnApp>
    </div>

    <p
      v-if="hasDue"
      class="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
      role="status"
    >
      Hay un cargo pendiente desde el {{ formatCalendarDate(nextChargeDate) }}. Flowbit lo genera solo cada hora<template v-if="isAdmin">; con «Generar ahora» no tienes que esperar</template>.
    </p>
    <p
      v-if="notice"
      class="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
      role="status"
    >
      {{ notice }}
    </p>
    <p
      v-if="errorMessage"
      class="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <p v-if="rows.length === 0 && !isLoading" class="mt-4 text-sm text-slate-500">
      <template v-if="status === 'draft'">Al activar el servicio, cada periodo genera aquí una orden de venta en borrador.</template>
      <template v-else>Todavía no se ha generado ningún cargo.</template>
    </p>

    <div v-if="rows.length > 0" class="mt-4 overflow-x-auto">
      <p v-if="pendingReview > 0" class="mb-3 text-sm text-amber-700">
        {{ pendingReview === 1 ? '1 orden en borrador por revisar' : `${pendingReview} órdenes en borrador por revisar` }}: confírmalas para que se cobren.
      </p>
      <table class="min-w-full text-sm">
        <thead>
          <tr class="text-left text-xs font-medium text-slate-500">
            <th scope="col" class="py-2 pr-4">Periodo</th>
            <th scope="col" class="py-2 pr-4">Orden</th>
            <th scope="col" class="py-2 pr-4 text-right">Sin impuestos</th>
            <th scope="col" class="py-2 pr-4 text-right">Total</th>
            <th scope="col" class="py-2 pr-4">Vence</th>
            <th scope="col" class="py-2 pr-4">Estado</th>
            <th scope="col" class="py-2"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="row in rows" :key="row.charge.id">
            <td class="py-3 pr-4 whitespace-nowrap text-slate-800">
              {{ formatCalendarDate(row.charge.period_start) }} – {{ formatCalendarDate(row.charge.period_end) }}
            </td>
            <td class="py-3 pr-4 whitespace-nowrap">
              <NuxtLink
                v-if="row.charge.order"
                :to="`/admin/orders/${row.charge.order.id}`"
                class="font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
              >
                {{ row.charge.order.name || 'Ver orden' }}
              </NuxtLink>
              <span v-else class="text-slate-400">Sin orden</span>
            </td>
            <td class="py-3 pr-4 text-right tabular-nums text-slate-700">{{ money(row.charge.amount_untaxed) }}</td>
            <td class="py-3 pr-4 text-right tabular-nums text-slate-800">
              {{ row.charge.order ? money(row.charge.order.amount_total) : '—' }}
            </td>
            <td class="py-3 pr-4 whitespace-nowrap text-slate-600">
              {{ row.charge.order?.payment_due_date ? formatCalendarDate(row.charge.order.payment_due_date) : '—' }}
            </td>
            <td class="py-3 pr-4">
              <BadgeApp :label="row.progress.label" :variant="row.progress.variant" />
            </td>
            <td class="py-3 text-right">
              <BtnApp
                v-if="row.canRegenerate"
                variant="secondary"
                size="sm"
                :disabled="isWorking"
                :aria-label="`Regenerar el cargo del ${formatCalendarDate(row.charge.period_start)}`"
                @click="handleRegenerate(row.charge.id)"
              >
                Regenerar
              </BtnApp>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="manualOrders.length > 0" class="mt-6">
      <h5 class="text-sm font-medium text-slate-700">Otras órdenes ligadas a este servicio</h5>
      <ul class="mt-2 divide-y divide-slate-100 text-sm">
        <li v-for="order in manualOrders" :key="order.id" class="flex flex-wrap items-center justify-between gap-3 py-2">
          <NuxtLink :to="`/admin/orders/${order.id}`" class="font-medium text-indigo-600 hover:text-indigo-800 hover:underline">
            {{ order.name || 'Ver orden' }}
          </NuxtLink>
          <span class="text-slate-500">{{ formatCalendarDate(String(order.order_date).slice(0, 10)) }}</span>
          <span class="tabular-nums text-slate-800">{{ money(order.amount_total) }}</span>
          <BadgeApp
            :label="serviceChargeProgress('generated', order).label"
            :variant="serviceChargeProgress('generated', order).variant"
          />
        </li>
      </ul>
    </div>
  </section>
</template>
