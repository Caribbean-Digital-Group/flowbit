<script lang="ts">
/** Acciones del ciclo de vida de un servicio. Todas son RPC solo para owner/admin. */
export type ServiceContractAction = 'activate' | 'rate' | 'pause' | 'resume' | 'renew' | 'cancel'
</script>

<script setup lang="ts">
/**
 * Diálogo de una acción sobre el servicio (TRY-169): activar, cambiar tarifa, pausar,
 * reanudar, renovar o cancelar. Muestra qué va a pasar y pide solo lo que esa acción necesita.
 */
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { ServiceContractLineRow, ServiceContractRow } from '~/types/service.types'

interface Props {
  modelValue: boolean
  action: ServiceContractAction | null
  contract: ServiceContractRow | null
  /** Tarifa base vigente, para proponerla al cambiarla. */
  baseRate?: ServiceContractLineRow | null
  /** Productos marcados como tarifa. */
  rateOptions?: ServiceProductOption[]
}

const props = withDefaults(defineProps<Props>(), { baseRate: null, rateOptions: () => [] })

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'done': [contract: ServiceContractRow]
}>()

const { activate, changeRate, pause, resume, renew, cancel } = useServiceContract()

const note = ref('')
const reason = ref('')
const newEndDate = ref('')
const rateProductId = ref('')
const ratePrice = ref(0)
const effectiveDate = ref('')
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const COPY: Record<ServiceContractAction, { title: string; confirm: string; variant: 'primary' | 'danger' }> = {
  activate: { title: 'Activar servicio', confirm: 'Activar', variant: 'primary' },
  rate: { title: 'Cambiar tarifa', confirm: 'Cambiar tarifa', variant: 'primary' },
  pause: { title: 'Pausar servicio', confirm: 'Pausar', variant: 'primary' },
  resume: { title: 'Reanudar servicio', confirm: 'Reanudar', variant: 'primary' },
  renew: { title: 'Renovar contrato', confirm: 'Renovar', variant: 'primary' },
  cancel: { title: 'Cancelar servicio', confirm: 'Cancelar servicio', variant: 'danger' }
}

const copy = computed(() => (props.action ? COPY[props.action] : null))

const money = (amount: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.contract?.currency || 'MXN' }).format(amount)

const explanation = computed((): string => {
  const contract = props.contract
  if (!contract || !props.action) return ''
  switch (props.action) {
    case 'activate':
      return `El servicio empieza a cobrarse: el primer cargo corresponde al ${formatCalendarDate(contract.start_date)}. Después de activar ya no se editan el cliente, la vigencia, la periodicidad ni la moneda.`
    case 'rate':
      return 'La tarifa nueva aplica a los periodos que inician en la fecha de vigencia o después. Los cargos ya generados no cambian.'
    case 'pause':
      return 'Mientras esté pausado no se generan cargos. Los periodos pausados no se cobran al reanudar.'
    case 'resume':
      return 'El servicio vuelve a cobrarse desde el siguiente periodo que inicia hoy o después.'
    case 'renew':
      return `El contrato termina el ${formatCalendarDate(contract.end_date)}. Indica la nueva fecha de fin; el cobro continúa donde se quedó.`
    case 'cancel':
      return 'El servicio deja de generar cargos y no se puede reactivar. Las órdenes ya generadas no se tocan.'
  }
})

/** Propone renovar por un plazo igual al del contrato. */
const proposedEndDate = (contract: ServiceContractRow): string => {
  const length = serviceDaysToExpiry(contract.end_date, contract.start_date)
  return addDaysToDateKey(contract.end_date, Math.max(1, length + 1))
}

watch(() => props.modelValue, (open) => {
  if (!open || !props.contract) return
  errorMessage.value = null
  note.value = ''
  reason.value = ''
  newEndDate.value = proposedEndDate(props.contract)
  rateProductId.value = props.baseRate?.product_id ?? ''
  ratePrice.value = Number(props.baseRate?.unit_price ?? 0)
  const today = localDateKey()
  const next = props.contract.next_charge_date ?? today
  effectiveDate.value = next > props.contract.end_date ? props.contract.end_date : next
})

const handleRateProductChange = (value: unknown) => {
  const product = props.rateOptions.find(p => p.value === value)
  if (product && product.value !== props.baseRate?.product_id) ratePrice.value = product.sale_price
}

const close = () => {
  if (!isSaving.value) emit('update:modelValue', false)
}

const validate = (): string | null => {
  const contract = props.contract
  if (!contract) return 'No hay servicio.'
  if (props.action === 'cancel' && !reason.value.trim()) return 'Indica el motivo de la cancelación.'
  if (props.action === 'renew' && (!newEndDate.value || newEndDate.value <= contract.end_date)) {
    return 'La nueva fecha de fin debe ser posterior a la actual.'
  }
  if (props.action === 'rate') {
    if (Number(ratePrice.value) < 0) return 'La tarifa no puede ser negativa.'
    if (!effectiveDate.value || effectiveDate.value < contract.start_date || effectiveDate.value > contract.end_date) {
      return 'La fecha de vigencia debe estar dentro del contrato.'
    }
  }
  return null
}

const submit = async () => {
  const contract = props.contract
  const action = props.action
  if (!contract || !action || isSaving.value) return
  const problem = validate()
  if (problem) { errorMessage.value = problem; return }

  isSaving.value = true
  errorMessage.value = null
  const result = await (() => {
    switch (action) {
      case 'activate': return activate(contract.id)
      case 'pause': return pause(contract.id, note.value)
      case 'resume': return resume(contract.id, note.value)
      case 'renew': return renew(contract.id, newEndDate.value, note.value)
      case 'cancel': return cancel(contract.id, reason.value.trim())
      case 'rate': return changeRate(contract.id, {
        unitPrice: Number(ratePrice.value),
        effectiveDate: effectiveDate.value,
        productId: rateProductId.value && rateProductId.value !== props.baseRate?.product_id ? rateProductId.value : null,
        note: note.value
      })
    }
  })()
  isSaving.value = false
  if (!result.contract) { errorMessage.value = result.error; return }
  emit('update:modelValue', false)
  emit('done', result.contract)
}
</script>

<template>
  <div
    v-if="modelValue && copy && contract"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="service-action-title"
    @click.self="close"
    @keydown.esc="close"
  >
    <div class="w-full max-w-lg rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50">
      <h2 id="service-action-title" class="text-xl font-bold text-slate-800">
        {{ copy.title }}
      </h2>
      <p class="mt-1 text-sm text-slate-500">
        {{ contract.contract_number }} · {{ contract.name }}
      </p>
      <p class="mt-4 text-sm text-slate-600">
        {{ explanation }}
      </p>

      <div v-if="action === 'rate'" class="mt-5 space-y-4">
        <p v-if="baseRate" class="text-sm text-slate-600">
          Tarifa actual: <span class="font-medium text-slate-800">{{ money(Number(baseRate.unit_price)) }}</span>
        </p>
        <FormSelect
          v-if="rateOptions.length > 0"
          id="service-action-rate-product"
          v-model="rateProductId"
          label="Tarifa"
          :options="rateOptions"
          size="md"
          @change="handleRateProductChange"
        />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            id="service-action-rate-price"
            v-model="ratePrice"
            type="number"
            label="Nuevo precio sin impuestos"
            :min="0"
            step="0.01"
            size="md"
          />
          <FormInput
            id="service-action-rate-date"
            v-model="effectiveDate"
            type="date"
            label="Vigente desde"
            :min="contract.start_date"
            :max="contract.end_date"
            size="md"
          />
        </div>
      </div>

      <FormInput
        v-if="action === 'renew'"
        id="service-action-end-date"
        v-model="newEndDate"
        class="mt-5"
        type="date"
        label="Nueva fecha de fin"
        :min="addDaysToDateKey(contract.end_date, 1)"
        size="md"
      />

      <FormTextArea
        v-if="action === 'cancel'"
        id="service-action-reason"
        v-model="reason"
        class="mt-5"
        label="Motivo de la cancelación"
        placeholder="Ej: el cliente cerró su oficina"
        :rows="3"
        required
      />

      <FormTextArea
        v-if="action === 'rate' || action === 'pause' || action === 'resume' || action === 'renew'"
        id="service-action-note"
        v-model="note"
        class="mt-5"
        label="Nota para el historial (opcional)"
        :rows="2"
      />

      <p
        v-if="errorMessage"
        class="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
        role="alert"
      >
        {{ errorMessage }}
      </p>

      <div class="mt-6 flex justify-end gap-3">
        <BtnApp variant="secondary" :disabled="isSaving" @click="close">Volver</BtnApp>
        <BtnApp :variant="copy.variant" :loading="isSaving" loading-text="Guardando…" @click="submit">
          {{ copy.confirm }}
        </BtnApp>
      </div>
    </div>
  </div>
</template>
