<script setup lang="ts">
import type { PricelistRow } from '~/composables/usePricelist'

interface Props {
  companyId: string | null
  partnerId: string
  /** Solo owner/admin cambian la asignación (el RLS lo impone igual). */
  canEdit?: boolean
}

const props = withDefaults(defineProps<Props>(), { canEdit: false })

const { getByCompany, getPartnerAssignment, setPartnerPricelist } = usePricelist()

const lists = shallowRef<PricelistRow[]>([])
const assignedId = ref<string>('')
const selectedId = ref<string>('')
const isLoading = ref(false)
const isSaving = ref(false)
const message = ref<{ kind: 'ok' | 'error', text: string } | null>(null)

const defaultList = computed(() => lists.value.find(l => l.is_default) ?? null)

const options = computed(() => [
  {
    value: '',
    label: defaultList.value ? `Predeterminada de la empresa («${defaultList.value.name}»)` : 'Precio base del producto'
  },
  ...lists.value.map(l => ({ value: l.id, label: l.code ? `${l.name} · ${l.code}` : l.name }))
])

const assignedName = computed(() => {
  if (!assignedId.value) return null
  return lists.value.find(l => l.id === assignedId.value)?.name ?? 'Lista archivada'
})

const load = async () => {
  const cid = props.companyId
  if (!cid || !props.partnerId) return
  isLoading.value = true
  try {
    const [all, assignment] = await Promise.all([
      getByCompany(cid),
      getPartnerAssignment(cid, props.partnerId)
    ])
    lists.value = all
    assignedId.value = assignment?.pricelist_id ?? ''
    selectedId.value = assignedId.value
  } finally {
    isLoading.value = false
  }
}

watch(() => [props.companyId, props.partnerId], () => { message.value = null; void load() }, { immediate: true })

const isDirty = computed(() => selectedId.value !== assignedId.value)

const save = async () => {
  const cid = props.companyId
  if (!cid) return
  isSaving.value = true
  message.value = null
  try {
    const ok = await setPartnerPricelist(cid, props.partnerId, selectedId.value || null)
    if (!ok) {
      message.value = { kind: 'error', text: 'No se pudo guardar. Solo owner o admin asignan listas de precios.' }
      return
    }
    assignedId.value = selectedId.value
    message.value = { kind: 'ok', text: 'Lista de precios actualizada.' }
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <section
    v-if="companyId && (lists.length || assignedId)"
    class="mt-6 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-lg shadow-slate-200/50"
  >
    <div class="flex flex-wrap items-end gap-4">
      <div class="min-w-[16rem] flex-1">
        <h3 class="text-sm font-semibold text-slate-800">Lista de precios</h3>
        <p class="mb-2 text-xs text-slate-500">
          Las órdenes de venta de este cliente toman el precio de esta lista. Siempre puedes cambiarlo en la línea.
        </p>
        <FormSelect
          v-if="canEdit"
          v-model="selectedId"
          :options="options"
          :disabled="isLoading || isSaving"
          size="sm"
        />
        <p v-else class="text-sm text-slate-700">
          {{ assignedName ?? (defaultList ? `Predeterminada («${defaultList.name}»)` : 'Precio base del producto') }}
        </p>
      </div>
      <BtnApp
        v-if="canEdit"
        size="sm"
        variant="primary"
        :disabled="!isDirty || isSaving"
        :loading="isSaving"
        loading-text="Guardando…"
        @click="save"
      >
        Guardar lista
      </BtnApp>
    </div>
    <p
      v-if="message"
      class="mt-3 text-sm"
      :class="message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'"
    >
      {{ message.text }}
    </p>
  </section>
</template>
