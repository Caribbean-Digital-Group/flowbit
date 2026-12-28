<script setup lang="ts">
import {
  DEFAULT_LABEL_FORMAT,
  LABEL_FORMATS,
  MAX_LABELS_PER_PRINT,
  buildLabelSheetHtml,
  getLabelFormat,
  planLabels,
  resolveLabelCode,
  type LabelFormatId,
  type LabelProduct
} from '~/utils/productLabels'

interface Props {
  modelValue: boolean
  products: LabelProduct[]
  /** Copias con las que abre cada producto (por id). Sin valor: 1. */
  initialCopies?: Record<string, number>
}

const props = withDefaults(defineProps<Props>(), {
  products: () => [],
  initialCopies: () => ({})
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const FORMAT_STORAGE_KEY = 'flowbit:label-format'

const format = ref<string>(DEFAULT_LABEL_FORMAT)
const showName = ref(true)
const showPrice = ref(true)
const copies = ref<Record<string, number>>({})
const popupBlocked = ref(false)

const readStoredFormat = (): LabelFormatId | null => {
  try {
    const stored = localStorage.getItem(FORMAT_STORAGE_KEY)
    return LABEL_FORMATS.find(f => f.id === stored)?.id ?? null
  } catch {
    return null
  }
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  popupBlocked.value = false
  copies.value = Object.fromEntries(props.products.map(p => [p.id, props.initialCopies[p.id] ?? 1]))
  format.value = readStoredFormat() ?? DEFAULT_LABEL_FORMAT
}, { immediate: true })

const formatOptions = LABEL_FORMATS.map(f => ({ value: f.id, label: f.label }))
const selectedFormat = computed(() => getLabelFormat(format.value))

const plan = computed(() => planLabels(
  props.products.map(product => ({ product, copies: Number(copies.value[product.id] ?? 0) }))
))

const sheetCount = computed(() => Math.ceil(plan.value.items.length / selectedFormat.value.perPage))

const skipReason = (reason: 'no_code' | 'invalid_code'): string =>
  reason === 'no_code'
    ? 'no tiene código de barras ni SKU'
    : 'su código tiene caracteres que no se pueden imprimir (acentos o ñ)'

const setAllCopies = (value: number) => {
  copies.value = Object.fromEntries(props.products.map(p => [p.id, value]))
}

const close = () => emit('update:modelValue', false)

const print = () => {
  if (plan.value.items.length === 0) return
  try { localStorage.setItem(FORMAT_STORAGE_KEY, selectedFormat.value.id) } catch { /* sin almacenamiento: no pasa nada */ }

  const html = buildLabelSheetHtml(plan.value.items, {
    format: selectedFormat.value.id,
    showName: showName.value,
    showPrice: showPrice.value
  })
  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) { popupBlocked.value = true; return }
  win.document.write(html)
  win.document.close()
  win.focus()
  close()
}
</script>

<template>
  <div
    v-if="modelValue"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="labels-modal-title"
    @click.self="close"
  >
    <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50">
      <h2 id="labels-modal-title" class="text-xl font-bold text-slate-800">
        Imprimir etiquetas
      </h2>
      <p class="mt-1 text-sm text-slate-500">
        Código de barras con el nombre y el precio de venta. Se usa el código de barras del producto o, si no tiene, su SKU.
      </p>

      <div class="mt-5 grid gap-4 sm:grid-cols-2">
        <FormSelect
          v-model="format"
          label="Formato de etiqueta"
          :options="formatOptions"
          :searchable="false"
        />
        <div class="flex flex-col justify-end gap-2 pb-1 text-sm text-slate-700">
          <label class="flex items-center gap-2">
            <input v-model="showName" type="checkbox" class="h-4 w-4 rounded border-slate-300 text-indigo-600">
            Mostrar nombre
          </label>
          <label class="flex items-center gap-2">
            <input v-model="showPrice" type="checkbox" class="h-4 w-4 rounded border-slate-300 text-indigo-600">
            Mostrar precio
          </label>
        </div>
      </div>
      <p class="mt-2 text-xs text-slate-500">
        {{ selectedFormat.description }} En el diálogo de impresión elige escala 100 % y sin márgenes.
      </p>

      <div class="mt-5 rounded-xl border border-slate-100">
        <div class="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span>Producto</span>
          <span class="flex items-center gap-3">
            <button type="button" class="normal-case text-indigo-600 hover:underline" @click="setAllCopies(1)">1 a todos</button>
            Copias
          </span>
        </div>
        <ul class="max-h-64 divide-y divide-slate-100 overflow-y-auto">
          <li
            v-for="p in products"
            :key="p.id"
            class="flex items-center justify-between gap-3 px-4 py-2"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-slate-800">{{ p.name }}</p>
              <p class="font-mono text-xs" :class="resolveLabelCode(p) ? 'text-slate-500' : 'text-amber-600'">
                {{ resolveLabelCode(p) ?? 'Sin código' }}
              </p>
            </div>
            <input
              v-model.number="copies[p.id]"
              type="number"
              min="0"
              :max="MAX_LABELS_PER_PRINT"
              step="1"
              :aria-label="`Copias de ${p.name}`"
              class="w-20 rounded-xl border border-slate-200 px-3 py-1.5 text-right text-sm text-slate-800 focus:border-indigo-400 focus:outline-none"
            >
          </li>
        </ul>
      </div>

      <div
        v-if="plan.skipped.length"
        class="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        <p class="font-semibold">No se imprimirán {{ plan.skipped.length }} producto(s):</p>
        <ul class="mt-1 list-disc space-y-0.5 pl-5">
          <li v-for="s in plan.skipped" :key="s.name">{{ s.name }}: {{ skipReason(s.reason) }}.</li>
        </ul>
        <p class="mt-1 text-xs text-amber-800">Agrega un código de barras o un SKU en el producto y vuelve a intentarlo.</p>
      </div>
      <p v-if="plan.truncated" class="mt-3 text-sm text-amber-700">
        Se imprimen como máximo {{ MAX_LABELS_PER_PRINT }} etiquetas por vez.
      </p>
      <p v-if="popupBlocked" class="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio y vuelve a intentarlo.
      </p>

      <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-slate-500">
          {{ plan.items.length }} etiqueta(s)<span v-if="plan.items.length"> · {{ sheetCount }} {{ selectedFormat.perPage === 1 ? 'página(s)' : 'hoja(s)' }}</span>
        </p>
        <div class="flex gap-3">
          <BtnApp variant="ghost" @click="close">
            Cancelar
          </BtnApp>
          <BtnApp variant="primary" :disabled="plan.items.length === 0" @click="print">
            Imprimir
          </BtnApp>
        </div>
      </div>
    </div>
  </div>
</template>
