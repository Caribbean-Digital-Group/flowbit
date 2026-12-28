<script setup lang="ts">
import type { ProductSupplierWithPartner } from '~/composables/useProductSupplier'
import { partnerLabel } from '~/composables/useProductSupplier'

interface Props {
  companyId: string | null
  productId: string
}

const props = withDefaults(defineProps<Props>(), {})

const { getByProduct, create, update, setPreferred, archive } = useProductSupplier()
const { getPartnersByCompany } = usePartner()

interface DraftRow {
  partner_id: string
  unit_cost: string
  supplier_sku: string
  lead_time_days: string
  min_quantity: string
}

const emptyDraft = (): DraftRow => ({
  partner_id: '',
  unit_cost: '',
  supplier_sku: '',
  lead_time_days: '0',
  min_quantity: '0'
})

const rows = shallowRef<ProductSupplierWithPartner[]>([])
const partnerOptions = ref<{ value: string; label: string }[]>([])
const draft = ref<DraftRow>(emptyDraft())
/** Fila en edición: `null` = ninguna, `'new'` = alta. */
const editingId = ref<string | null>(null)
const isLoading = ref(false)
const isSaving = ref(false)
const message = ref<{ kind: 'ok' | 'error'; text: string } | null>(null)

const money = (value: number | null): string =>
  value === null
    ? 'Sin costo'
    : new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 4 }).format(value)

const availablePartnerOptions = computed(() => {
  const used = new Set(rows.value.filter((r) => r.id !== editingId.value).map((r) => r.partner_id))
  return partnerOptions.value.filter((o) => !used.has(o.value))
})

const load = async () => {
  const cid = props.companyId
  if (!cid || !props.productId) return
  isLoading.value = true
  try {
    const [suppliers, partners] = await Promise.all([
      getByProduct(cid, props.productId),
      partnerOptions.value.length ? Promise.resolve(null) : getPartnersByCompany(cid)
    ])
    rows.value = suppliers
    if (partners) {
      partnerOptions.value = partners
        .map((p) => ({ value: p.id, label: (p.display_name?.trim() || p.name)?.trim() || p.id }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))
    }
  } finally {
    isLoading.value = false
  }
}

watch(
  () => [props.companyId, props.productId],
  () => {
    partnerOptions.value = []
    editingId.value = null
    message.value = null
    void load()
  },
  { immediate: true }
)

const startNew = () => {
  draft.value = emptyDraft()
  editingId.value = 'new'
  message.value = null
}

const startEdit = (row: ProductSupplierWithPartner) => {
  draft.value = {
    partner_id: row.partner_id,
    unit_cost: row.unit_cost === null ? '' : String(row.unit_cost),
    supplier_sku: row.supplier_sku ?? '',
    lead_time_days: String(row.lead_time_days),
    min_quantity: String(row.min_quantity)
  }
  editingId.value = row.id
  message.value = null
}

const toNonNegative = (value: string): number | null => {
  if (value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN
}

const save = async () => {
  const cid = props.companyId
  if (!cid || !editingId.value) return
  const unitCost = toNonNegative(draft.value.unit_cost)
  const leadTime = toNonNegative(draft.value.lead_time_days) ?? 0
  const minQuantity = toNonNegative(draft.value.min_quantity) ?? 0
  if (!draft.value.partner_id) {
    message.value = { kind: 'error', text: 'Elige el proveedor.' }
    return
  }
  if (Number.isNaN(unitCost) || Number.isNaN(leadTime) || Number.isNaN(minQuantity)) {
    message.value = { kind: 'error', text: 'Costo, días de entrega y cantidad mínima deben ser números positivos.' }
    return
  }

  const payload = {
    partner_id: draft.value.partner_id,
    unit_cost: unitCost,
    supplier_sku: draft.value.supplier_sku.trim() || null,
    lead_time_days: Math.round(leadTime),
    min_quantity: minQuantity
  }

  isSaving.value = true
  message.value = null
  try {
    const saved = editingId.value === 'new'
      ? await create(cid, props.productId, { ...payload, is_preferred: rows.value.length === 0 })
      : await update(cid, editingId.value, payload)
    if (!saved) {
      message.value = { kind: 'error', text: 'No se pudo guardar. Revisa que el proveedor no esté repetido.' }
      return
    }
    editingId.value = null
    message.value = { kind: 'ok', text: 'Proveedor guardado.' }
    await load()
  } finally {
    isSaving.value = false
  }
}

const runAction = async (action: () => Promise<boolean>, okText: string) => {
  isSaving.value = true
  message.value = null
  try {
    const ok = await action()
    message.value = ok ? { kind: 'ok', text: okText } : { kind: 'error', text: 'No se pudo completar la acción.' }
    if (ok) await load()
  } finally {
    isSaving.value = false
  }
}

const makePreferred = (row: ProductSupplierWithPartner) => {
  const cid = props.companyId
  if (!cid) return
  void runAction(() => setPreferred(cid, row.id), `${partnerLabel(row.partner)} es ahora el proveedor preferido.`)
}

const remove = (row: ProductSupplierWithPartner) => {
  const cid = props.companyId
  if (!cid) return
  void runAction(() => archive(cid, row.id), 'Proveedor quitado del producto.')
}
</script>

<template>
  <section v-if="companyId" class="rounded-2xl bg-white shadow-lg shadow-slate-200/50">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
      <div>
        <h3 class="text-base font-semibold text-slate-800">Proveedores</h3>
        <p class="text-sm text-slate-500">
          A quién le compras este producto y en qué condiciones. «Por reabastecer» sugiere el preferido o, si no hay, el de menor costo.
        </p>
      </div>
      <BtnApp
        v-if="editingId === null"
        variant="secondary"
        size="sm"
        :disabled="isLoading || isSaving"
        @click="startNew"
      >
        Agregar proveedor
      </BtnApp>
    </div>

    <div class="px-6 py-4">
      <p v-if="isLoading" class="text-sm text-slate-500">Cargando proveedores…</p>

      <p v-else-if="rows.length === 0 && editingId === null" class="text-sm text-slate-500">
        Sin proveedores registrados. Agrega uno o más para comparar costos y tiempos de entrega al reabastecer.
      </p>

      <ul v-else class="divide-y divide-slate-100">
        <li v-for="row in rows" :key="row.id" class="flex flex-wrap items-center gap-3 py-3">
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-2 text-sm font-medium text-slate-800">
              {{ partnerLabel(row.partner) }}
              <span v-if="row.is_preferred" class="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">Preferido</span>
            </p>
            <p class="text-xs text-slate-500">
              {{ money(row.unit_cost) }}
              · entrega en {{ row.lead_time_days === 1 ? '1 día' : `${row.lead_time_days} días` }}
              <template v-if="row.min_quantity > 0"> · mínimo {{ row.min_quantity }}</template>
              <template v-if="row.supplier_sku"> · SKU {{ row.supplier_sku }}</template>
            </p>
          </div>
          <div v-if="editingId === null" class="flex flex-wrap gap-1">
            <button
              v-if="!row.is_preferred"
              type="button"
              class="rounded-xl px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              :disabled="isSaving"
              @click="makePreferred(row)"
            >
              Hacer preferido
            </button>
            <button
              type="button"
              class="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              :disabled="isSaving"
              @click="startEdit(row)"
            >
              Editar
            </button>
            <button
              type="button"
              class="rounded-xl px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              :disabled="isSaving"
              @click="remove(row)"
            >
              Quitar
            </button>
          </div>
        </li>
      </ul>

      <form
        v-if="editingId !== null"
        class="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-5"
        @submit.prevent="save"
      >
        <div class="lg:col-span-2">
          <FormSelect
            v-model="draft.partner_id"
            label="Proveedor"
            :options="availablePartnerOptions"
            placeholder="Elige un contacto"
            :disabled="editingId !== 'new'"
            size="sm"
          />
        </div>
        <FormInput v-model="draft.unit_cost" type="number" label="Costo" min="0" step="0.01" placeholder="Costo del producto" size="sm" />
        <FormInput v-model="draft.lead_time_days" type="number" label="Días de entrega" min="0" step="1" size="sm" />
        <FormInput v-model="draft.min_quantity" type="number" label="Cantidad mínima" min="0" step="any" size="sm" />
        <div class="sm:col-span-2 lg:col-span-2">
          <FormInput v-model="draft.supplier_sku" label="SKU del proveedor" :maxlength="100" size="sm" />
        </div>
        <div class="flex items-end gap-2 sm:col-span-2 lg:col-span-3 lg:justify-end">
          <BtnApp variant="ghost" size="sm" type="button" :disabled="isSaving" @click="editingId = null">
            Cancelar
          </BtnApp>
          <BtnApp variant="primary" size="sm" type="submit" :disabled="isSaving">
            {{ isSaving ? 'Guardando…' : 'Guardar proveedor' }}
          </BtnApp>
        </div>
      </form>

      <p
        v-if="message"
        class="mt-3 text-sm"
        :class="message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-600'"
        :role="message.kind === 'ok' ? 'status' : 'alert'"
      >
        {{ message.text }}
      </p>
    </div>
  </section>
</template>
