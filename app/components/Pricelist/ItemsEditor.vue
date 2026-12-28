<script setup lang="ts">
import type { PricelistItemWithProduct } from '~/composables/usePricelist'
import { validateTierDrafts, type PricelistTierDraft } from '~/utils/pricelist'

interface Props {
  pricelistId: string
  companyId: string
  currency?: string
  /** Solo owner/admin editan (el RLS lo impone igual). */
  canEdit?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  currency: 'MXN',
  canEdit: false
})

const emit = defineEmits<{
  saved: [count: number]
}>()

const { getItems, saveItems } = usePricelist()
const { getProductsByCompany } = useProduct()

// `type` (no `interface`) para que sea asignable a las opciones genéricas de FormSelect.
type ProductOption = { value: string, label: string, basePrice: number }

const drafts = ref<PricelistTierDraft[]>([])
const snapshot = ref<PricelistTierDraft[]>([])
const productOptions = shallowRef<ProductOption[]>([])
const isLoading = ref(false)
const isSaving = ref(false)
const isEditing = ref(false)
const errors = ref<string[]>([])
const savedMessage = ref<string | null>(null)
const filter = ref('')

const basePriceById = computed(() => {
  const map = new Map<string, number>()
  for (const o of productOptions.value) map.set(o.value, o.basePrice)
  return map
})

const labelById = computed(() => {
  const map = new Map<string, string>()
  for (const o of productOptions.value) map.set(o.value, o.label)
  return map
})

const toDraft = (row: PricelistItemWithProduct): PricelistTierDraft => ({
  product_id: row.product_id,
  min_quantity: Number(row.min_quantity ?? 1),
  price: Number(row.price ?? 0),
  discount_percent: Number(row.discount_percent ?? 0),
  start_date: row.start_date ?? '',
  end_date: row.end_date ?? ''
})

const load = async () => {
  if (!props.pricelistId || !props.companyId) return
  isLoading.value = true
  try {
    const [items, products] = await Promise.all([
      getItems(props.pricelistId),
      getProductsByCompany(props.companyId)
    ])
    productOptions.value = products
      .filter(p => p.status !== 'inactive' && p.status !== 'discontinued')
      .map(p => ({
        value: p.id,
        label: p.sku ? `${p.name} · ${p.sku}` : p.name,
        basePrice: Number(p.sale_price ?? 0)
      }))
    drafts.value = items.map(toDraft)
    snapshot.value = drafts.value.map(d => ({ ...d }))
  } finally {
    isLoading.value = false
  }
}

watch(() => [props.pricelistId, props.companyId], () => { isEditing.value = false; void load() }, { immediate: true })

const visibleRows = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return drafts.value
    .map((draft, index) => ({ draft, index }))
    .filter(({ draft }) => !term || (labelById.value.get(draft.product_id) ?? '').toLowerCase().includes(term))
})

const formatCurrency = (value: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: props.currency || 'MXN' }).format(value || 0)

const netPrice = (d: PricelistTierDraft): number =>
  Math.round(d.price * (1 - d.discount_percent / 100) * 100) / 100

const addRow = () => {
  drafts.value.push({ product_id: '', min_quantity: 1, price: 0, discount_percent: 0, start_date: '', end_date: '' })
}

const removeRow = (index: number) => {
  drafts.value.splice(index, 1)
}

/** Al elegir producto en un renglón nuevo, propone su precio base como punto de partida. */
const onProductChange = (index: number, productId: string) => {
  const row = drafts.value[index]
  if (!row) return
  row.product_id = productId
  if (row.price === 0) row.price = basePriceById.value.get(productId) ?? 0
}

const startEdit = () => {
  errors.value = []
  savedMessage.value = null
  isEditing.value = true
  if (!drafts.value.length) addRow()
}

const cancelEdit = () => {
  drafts.value = snapshot.value.map(d => ({ ...d }))
  errors.value = []
  isEditing.value = false
}

const save = async () => {
  // Renglones totalmente vacíos se ignoran en lugar de marcarse como error.
  const cleaned = drafts.value.filter(d => d.product_id || d.price !== 0)
  const problems = validateTierDrafts(cleaned)
  if (problems.length) { errors.value = problems; return }

  isSaving.value = true
  errors.value = []
  try {
    const ok = await saveItems(props.pricelistId, cleaned)
    if (!ok) {
      errors.value = ['No se pudieron guardar los precios. Solo owner o admin pueden editar listas de precios.']
      return
    }
    isEditing.value = false
    savedMessage.value = 'Precios guardados.'
    emit('saved', cleaned.length)
    await load()
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <section class="mt-8 rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/50">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
      <div>
        <h3 class="text-base font-semibold text-slate-800">Precios por producto</h3>
        <p class="text-sm text-slate-500">
          Un renglón por escalón: el precio aplica desde la cantidad mínima. Sin escalón, se usa el precio base del producto.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <template v-if="isEditing">
          <BtnApp size="sm" variant="secondary" :disabled="isSaving" @click="cancelEdit">Cancelar</BtnApp>
          <BtnApp size="sm" variant="primary" :disabled="isSaving" @click="save">
            {{ isSaving ? 'Guardando…' : 'Guardar precios' }}
          </BtnApp>
        </template>
        <BtnApp v-else-if="canEdit" size="sm" variant="primary" :disabled="isLoading" @click="startEdit">
          Editar precios
        </BtnApp>
      </div>
    </header>

    <div class="px-6 py-4 space-y-4">
      <div v-if="errors.length" class="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
        <p v-for="(e, i) in errors" :key="i">{{ e }}</p>
      </div>
      <p v-else-if="savedMessage" class="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
        {{ savedMessage }}
      </p>

      <p v-if="!canEdit && !isEditing" class="text-xs text-slate-500">
        Solo owner o admin pueden cambiar los precios de una lista.
      </p>

      <div v-if="drafts.length > 8" class="max-w-sm">
        <FormInput v-model="filter" type="search" placeholder="Filtrar por producto…" size="sm" />
      </div>

      <p v-if="isLoading" class="text-sm text-slate-500">Cargando precios…</p>
      <p v-else-if="!drafts.length" class="text-sm text-slate-500">
        Esta lista aún no tiene precios. {{ canEdit ? 'Usa «Editar precios» para agregar el primero.' : '' }}
      </p>

      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[720px] text-sm">
          <thead>
            <tr class="text-left text-xs uppercase tracking-wide text-slate-500">
              <th class="py-2 pr-3 font-medium">Producto</th>
              <th class="py-2 pr-3 font-medium w-28">Desde (cant.)</th>
              <th class="py-2 pr-3 font-medium w-32">Precio</th>
              <th class="py-2 pr-3 font-medium w-24">Desc. %</th>
              <th class="py-2 pr-3 font-medium w-28 text-right">Neto</th>
              <th class="py-2 pr-3 font-medium w-56">Vigencia (opcional)</th>
              <th v-if="isEditing" class="py-2 w-10"><span class="sr-only">Quitar</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="{ draft, index } in visibleRows" :key="index" class="align-top">
              <td class="py-2 pr-3">
                <FormSelect
                  v-if="isEditing"
                  :model-value="draft.product_id"
                  :options="productOptions"
                  placeholder="Elige un producto"
                  searchable
                  size="sm"
                  @update:model-value="(v: unknown) => onProductChange(index, String(v ?? ''))"
                />
                <div v-else>
                  <p class="font-medium text-slate-800">{{ labelById.get(draft.product_id) ?? 'Producto archivado' }}</p>
                  <p class="text-xs text-slate-500">
                    Base: {{ formatCurrency(basePriceById.get(draft.product_id) ?? 0) }}
                  </p>
                </div>
              </td>
              <td class="py-2 pr-3">
                <FormInput v-if="isEditing" v-model="draft.min_quantity" type="number" :min="0.001" step="any" size="sm" />
                <span v-else>{{ draft.min_quantity }}</span>
              </td>
              <td class="py-2 pr-3">
                <FormInput v-if="isEditing" v-model="draft.price" type="number" :min="0" step="0.01" size="sm" />
                <span v-else>{{ formatCurrency(draft.price) }}</span>
              </td>
              <td class="py-2 pr-3">
                <FormInput v-if="isEditing" v-model="draft.discount_percent" type="number" :min="0" :max="100" step="0.01" size="sm" />
                <span v-else>{{ draft.discount_percent ? `${draft.discount_percent}%` : '—' }}</span>
              </td>
              <td class="py-2 pr-3 text-right font-medium text-slate-800">{{ formatCurrency(netPrice(draft)) }}</td>
              <td class="py-2 pr-3">
                <div v-if="isEditing" class="grid grid-cols-2 gap-2">
                  <FormInput v-model="draft.start_date" type="date" size="sm" />
                  <FormInput v-model="draft.end_date" type="date" size="sm" />
                </div>
                <span v-else class="text-slate-500">
                  {{ draft.start_date || draft.end_date ? `${draft.start_date || '…'} → ${draft.end_date || '…'}` : 'Siempre' }}
                </span>
              </td>
              <td v-if="isEditing" class="py-2">
                <button
                  type="button"
                  class="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="Quitar renglón"
                  @click="removeRow(index)"
                >
                  <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <button
        v-if="isEditing"
        type="button"
        class="text-sm font-medium text-indigo-600 hover:text-indigo-800"
        @click="addRow"
      >
        + Agregar renglón
      </button>
    </div>
  </section>
</template>
