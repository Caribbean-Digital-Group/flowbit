<script setup lang="ts">
/**
 * Conceptos que un servicio cobra cada periodo (TRY-169): la tarifa base y los cargos extra.
 *
 * - En borrador se edita todo, también la tarifa base.
 * - Con el servicio activo, la tarifa base solo cambia con «Cambiar tarifa» (queda con vigencia e
 *   historial) y los cargos extra los agrega o quita owner/admin.
 * La base vuelve a validar cada regla; aquí solo se decide qué se ofrece.
 */
import type { ServiceContractLineView } from '~/composables/useServiceContract'
import type { ServiceProductOption } from '~/composables/useServiceRateOptions'
import type { ServiceContractStatus } from '~/types/service.types'

interface Props {
  contractId: string
  companyId: string
  currency: string
  status: ServiceContractStatus
  /** Inicio del contrato: fecha de referencia del importe mientras el servicio no empieza. */
  startDate: string
  /** Quien ve la pantalla puede editar este servicio en borrador. */
  canEditDraft?: boolean
  isAdmin?: boolean
  /** Cambia para volver a leer los conceptos (por ejemplo, tras un cambio de tarifa). */
  refreshKey?: number
}

const props = withDefaults(defineProps<Props>(), { canEditDraft: false, isAdmin: false, refreshKey: 0 })

const emit = defineEmits<{
  'changed': []
  'change-rate': []
  'loaded': [lines: ServiceContractLineView[]]
}>()

const { getLines, addLine, updateLine, removeLine } = useServiceContract()
const { getServiceProducts } = useServiceRateOptions()

interface LineDraft {
  id: string | null
  product_id: string
  description: string
  quantity: number
  unit_price: number
  tax_rate: number
  is_base_rate: boolean
}

const lines = ref<ServiceContractLineView[]>([])
const products = ref<ServiceProductOption[]>([])
const isLoading = ref(false)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)
const draft = ref<LineDraft | null>(null)

const today = localDateKey()
/** Día con el que se calcula el importe: hoy, o el inicio si el contrato aún no empieza. */
const referenceDate = computed(() => (props.startDate > today ? props.startDate : today))

const isDraft = computed(() => props.status === 'draft')
const canEditAll = computed(() => isDraft.value && props.canEditDraft)
const canEditExtras = computed(() => canEditAll.value || (props.isAdmin && ['active', 'paused', 'ended'].includes(props.status)))
const canChangeRate = computed(() => props.isAdmin && (props.status === 'active' || props.status === 'paused'))

const baseRate = computed(() => currentServiceBaseRate(lines.value))
const totals = computed(() => serviceContractTotals(lines.value, referenceDate.value))

const productOptions = computed(() =>
  products.value
    .filter(p => (draft.value?.is_base_rate ? p.is_rate : true))
    .map(p => ({ value: p.value, label: p.is_rate ? `${p.label} · tarifa` : p.label }))
)

const money = (amount: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.currency || 'MXN' }).format(amount)

const lineAmount = (line: ServiceContractLineView): number => Number(line.quantity) * Number(line.unit_price)

const validityLabel = (line: ServiceContractLineView): string => {
  if (line.valid_from && line.valid_to) return `${formatCalendarDate(line.valid_from)} – ${formatCalendarDate(line.valid_to)}`
  if (line.valid_from) return `Desde ${formatCalendarDate(line.valid_from)}`
  if (line.valid_to) return `Hasta ${formatCalendarDate(line.valid_to)}`
  return 'Todo el contrato'
}

const canEditLine = (line: ServiceContractLineView): boolean => {
  if (canEditAll.value) return true
  // Fuera de borrador: solo cargos extra todavía vigentes.
  return canEditExtras.value && !line.is_base_rate && !line.valid_to
}

const load = async () => {
  if (!props.contractId) return
  isLoading.value = true
  try {
    lines.value = await getLines(props.contractId)
    emit('loaded', lines.value)
  } finally {
    isLoading.value = false
  }
}

watch(() => [props.contractId, props.refreshKey], load, { immediate: true })
watch(() => props.companyId, async (cid) => {
  products.value = cid ? await getServiceProducts(cid) : []
}, { immediate: true })

const startDraft = (isBaseRate: boolean) => {
  errorMessage.value = null
  draft.value = { id: null, product_id: '', description: '', quantity: 1, unit_price: 0, tax_rate: 0, is_base_rate: isBaseRate }
}

const editLine = (line: ServiceContractLineView) => {
  errorMessage.value = null
  draft.value = {
    id: line.id,
    product_id: line.product_id,
    description: line.description,
    quantity: Number(line.quantity),
    unit_price: Number(line.unit_price),
    tax_rate: Number(line.tax_rate),
    is_base_rate: line.is_base_rate
  }
}

/** Al elegir producto se proponen su nombre, precio e impuesto. */
const handleProductChange = (value: unknown) => {
  const product = products.value.find(p => p.value === value)
  if (!product || !draft.value) return
  draft.value.description = product.label
  draft.value.unit_price = product.sale_price
  draft.value.tax_rate = product.tax_rate
}

const saveDraft = async () => {
  const current = draft.value
  if (!current) return
  if (!current.product_id) { errorMessage.value = 'Elige un producto.'; return }
  if (!(Number(current.quantity) > 0)) { errorMessage.value = 'La cantidad debe ser mayor que cero.'; return }
  if (Number(current.unit_price) < 0) { errorMessage.value = 'El precio no puede ser negativo.'; return }

  isSaving.value = true
  errorMessage.value = null
  const values = {
    product_id: current.product_id,
    description: current.description.trim(),
    quantity: Number(current.quantity),
    unit_price: Number(current.unit_price),
    tax_rate: Number(current.tax_rate) || 0
  }
  const problem = current.id
    ? await updateLine(current.id, values)
    : await addLine(props.companyId, {
        ...values,
        service_contract_id: props.contractId,
        is_base_rate: current.is_base_rate,
        sequence: current.is_base_rate ? 0 : 10
      })
  isSaving.value = false
  if (problem) { errorMessage.value = problem; return }
  draft.value = null
  await load()
  emit('changed')
}

const handleRemove = async (line: ServiceContractLineView) => {
  isSaving.value = true
  errorMessage.value = null
  const problem = await removeLine(line.id)
  isSaving.value = false
  if (problem) { errorMessage.value = problem; return }
  await load()
  emit('changed')
}
</script>

<template>
  <section class="mt-8" aria-labelledby="service-lines-title">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2">
      <h4 id="service-lines-title" class="text-base font-medium text-slate-700">
        Qué se cobra cada periodo
      </h4>
      <div class="flex flex-wrap gap-2">
        <BtnApp v-if="canChangeRate && baseRate" variant="secondary" size="sm" @click="emit('change-rate')">
          Cambiar tarifa
        </BtnApp>
        <BtnApp v-if="canEditAll && !baseRate && !draft" variant="primary" size="sm" @click="startDraft(true)">
          Agregar tarifa base
        </BtnApp>
        <BtnApp v-if="canEditExtras && !draft" variant="secondary" size="sm" @click="startDraft(false)">
          Agregar cargo extra
        </BtnApp>
      </div>
    </div>

    <p
      v-if="isDraft && !baseRate && !isLoading"
      class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
      role="status"
    >
      Falta la tarifa base. Sin ella el servicio no se puede activar.
      <template v-if="products.length > 0 && !products.some(p => p.is_rate)">
        Marca un producto como «tarifa de servicio» en Productos para poder elegirlo.
      </template>
    </p>

    <p
      v-if="errorMessage"
      class="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <div
      v-if="draft"
      class="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4"
    >
      <p class="text-sm font-medium text-slate-700">
        {{ draft.id ? 'Editar concepto' : draft.is_base_rate ? 'Tarifa base' : 'Cargo extra' }}
      </p>
      <div class="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-6">
        <FormSelect
          id="service-line-product"
          v-model="draft.product_id"
          class="lg:col-span-2"
          :label="draft.is_base_rate ? 'Tarifa' : 'Producto'"
          placeholder="Selecciona…"
          :options="productOptions"
          size="md"
          @change="handleProductChange"
        />
        <FormInput
          id="service-line-description"
          v-model="draft.description"
          class="lg:col-span-2"
          label="Descripción en la orden"
          size="md"
        />
        <FormInput
          id="service-line-quantity"
          v-model="draft.quantity"
          type="number"
          label="Cantidad"
          :min="0"
          step="any"
          size="md"
        />
        <FormInput
          id="service-line-price"
          v-model="draft.unit_price"
          type="number"
          label="Precio sin impuestos"
          :min="0"
          step="0.01"
          size="md"
        />
      </div>
      <div class="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-6">
        <FormInput
          id="service-line-tax"
          v-model="draft.tax_rate"
          type="number"
          label="IVA %"
          :min="0"
          :max="100"
          step="0.01"
          size="md"
        />
      </div>
      <div class="mt-4 flex justify-end gap-3">
        <BtnApp variant="secondary" size="sm" :disabled="isSaving" @click="draft = null">Cancelar</BtnApp>
        <BtnApp variant="primary" size="sm" :loading="isSaving" loading-text="Guardando…" @click="saveDraft">
          Guardar concepto
        </BtnApp>
      </div>
    </div>

    <p v-if="isLoading" class="mt-4 text-sm text-slate-500" role="status">Cargando conceptos…</p>

    <div v-else-if="lines.length > 0" class="mt-4 overflow-x-auto">
      <table class="w-full text-sm">
        <thead>
          <tr class="text-left text-slate-500">
            <th scope="col" class="py-2 pr-4 font-medium">Concepto</th>
            <th scope="col" class="py-2 pr-4 font-medium text-right">Cantidad</th>
            <th scope="col" class="py-2 pr-4 font-medium text-right">Precio</th>
            <th scope="col" class="py-2 pr-4 font-medium text-right">IVA</th>
            <th scope="col" class="py-2 pr-4 font-medium text-right">Importe</th>
            <th scope="col" class="py-2 pr-4 font-medium">Vigencia</th>
            <th scope="col" class="py-2 font-medium"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr
            v-for="line in lines"
            :key="line.id"
            :class="isServiceLineValidOn(line, referenceDate) ? 'text-slate-800' : 'text-slate-400'"
          >
            <td class="py-3 pr-4">
              {{ line.description }}
              <span
                v-if="line.is_base_rate"
                class="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700"
              >Tarifa base</span>
            </td>
            <td class="py-3 pr-4 text-right tabular-nums">{{ Number(line.quantity) }}</td>
            <td class="py-3 pr-4 text-right tabular-nums">{{ money(Number(line.unit_price)) }}</td>
            <td class="py-3 pr-4 text-right tabular-nums">{{ Number(line.tax_rate) }}%</td>
            <td class="py-3 pr-4 text-right tabular-nums">{{ money(lineAmount(line)) }}</td>
            <td class="py-3 pr-4">{{ validityLabel(line) }}</td>
            <td class="py-3 text-right whitespace-nowrap">
              <template v-if="canEditLine(line) && !draft">
                <button
                  type="button"
                  class="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                  @click="editLine(line)"
                >
                  Editar
                </button>
                <button
                  type="button"
                  class="ml-3 text-xs font-medium text-red-500 hover:text-red-700"
                  :disabled="isSaving"
                  @click="handleRemove(line)"
                >
                  Quitar
                </button>
              </template>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="border-t border-slate-200 text-slate-600">
            <td colspan="4" class="py-2 pr-4 text-right">Subtotal por periodo</td>
            <td class="py-2 pr-4 text-right tabular-nums">{{ money(totals.untaxed) }}</td>
            <td colspan="2" />
          </tr>
          <tr class="text-slate-600">
            <td colspan="4" class="py-1 pr-4 text-right">Impuestos</td>
            <td class="py-1 pr-4 text-right tabular-nums">{{ money(totals.tax) }}</td>
            <td colspan="2" />
          </tr>
          <tr class="font-semibold text-slate-800">
            <td colspan="4" class="py-2 pr-4 text-right">Total por periodo</td>
            <td class="py-2 pr-4 text-right tabular-nums">{{ money(totals.total) }}</td>
            <td colspan="2" />
          </tr>
        </tfoot>
      </table>
    </div>

    <p v-else-if="!draft" class="mt-4 text-sm text-slate-500">
      Este servicio todavía no tiene conceptos.
    </p>
  </section>
</template>
