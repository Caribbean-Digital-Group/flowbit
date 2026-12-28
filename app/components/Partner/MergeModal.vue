<script setup lang="ts">
import type { MergePreview } from '~/utils/partnerDuplicates'

interface MergeContact {
  id: string
  name: string
  display_name?: string | null
  email?: string | null
}

interface Props {
  modelValue: boolean
  companyId: string
  /** Contacto que se retira. */
  source: MergeContact
  /** Contacto que se conserva. Sin él, se elige de `candidates`. */
  target?: MergeContact | null
  candidates?: MergeContact[]
}

const props = withDefaults(defineProps<Props>(), { target: null, candidates: () => [] })

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'merged': [targetId: string]
}>()

const { lastError, previewMerge, mergePartner } = usePartnerMerge()

const selectedId = ref<string>('')
const preview = ref<MergePreview | null>(null)
const isLoading = ref(false)
const isMerging = ref(false)
let previewSeq = 0

const contactName = (contact: MergeContact): string => contact.display_name?.trim() || contact.name

const targetId = computed(() => props.target?.id ?? selectedId.value)
const targetContact = computed(() =>
  props.target ?? props.candidates.find(c => c.id === selectedId.value) ?? null
)
const options = computed(() =>
  props.candidates
    .filter(c => c.id !== props.source.id)
    .map(c => ({ value: c.id, label: c.email ? `${contactName(c)} · ${c.email}` : contactName(c) }))
)

const canMerge = computed(() => !!preview.value && !preview.value.blocker && !isLoading.value && !isMerging.value)

const loadPreview = async () => {
  const seq = ++previewSeq
  preview.value = null
  if (!props.modelValue || !targetId.value) {
    isLoading.value = false
    return
  }
  isLoading.value = true
  const result = await previewMerge(props.companyId, props.source.id, targetId.value)
  if (seq !== previewSeq) return
  preview.value = result
  isLoading.value = false
}

watch(() => props.modelValue, (open) => { if (open) { selectedId.value = ''; lastError.value = null } })
watch([() => props.modelValue, () => props.source.id, targetId], () => void loadPreview(), { immediate: true })

const close = () => {
  if (!isMerging.value) emit('update:modelValue', false)
}

const confirmMerge = async () => {
  const target = targetId.value
  if (!canMerge.value || !target) return
  isMerging.value = true
  const ok = await mergePartner(props.companyId, props.source.id, target)
  isMerging.value = false
  if (!ok) return
  emit('update:modelValue', false)
  emit('merged', target)
}
</script>

<template>
  <div
    v-if="modelValue"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="merge-modal-title"
    @click.self="close"
    @keydown.esc="close"
  >
    <div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50">
      <h2 id="merge-modal-title" class="text-xl font-bold text-slate-800">
        Fusionar contacto
      </h2>
      <p class="mt-1 text-sm text-slate-500">
        Todo lo de «{{ contactName(source) }}» pasa al contacto que conserves. No se puede deshacer.
      </p>

      <FormSelect
        v-if="!target"
        v-model="selectedId"
        class="mt-5"
        label="Contacto que se conserva"
        placeholder="Busca por nombre o correo"
        :options="options"
      />

      <dl v-if="targetContact" class="mt-5 grid gap-3 sm:grid-cols-2">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <dt class="text-xs font-semibold text-slate-500">Se retira</dt>
          <dd class="mt-1 text-sm font-medium text-slate-800">{{ contactName(source) }}</dd>
          <dd class="truncate text-xs text-slate-500">{{ source.email || 'Sin correo' }}</dd>
        </div>
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <dt class="text-xs font-semibold text-emerald-700">Se conserva</dt>
          <dd class="mt-1 text-sm font-medium text-slate-800">{{ contactName(targetContact) }}</dd>
          <dd class="truncate text-xs text-slate-500">{{ targetContact.email || 'Sin correo' }}</dd>
        </div>
      </dl>

      <p v-if="isLoading" class="mt-5 text-sm text-slate-500" role="status">Revisando qué se mueve…</p>

      <p
        v-else-if="preview?.blocker"
        class="mt-5 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        role="alert"
      >
        {{ preview.blocker }}
      </p>

      <div v-else-if="preview" class="mt-5 text-sm text-slate-700">
        <p class="font-semibold text-slate-800">Qué se mueve</p>
        <ul v-if="preview.moved.length" class="mt-2 list-disc space-y-1 pl-5">
          <li v-for="item in preview.moved" :key="item">{{ item }}</li>
        </ul>
        <p v-else class="mt-2 text-slate-500">No tiene movimientos: solo se retira de tu lista.</p>
        <p class="mt-3 text-xs text-slate-500">
          Los datos que le falten al contacto que conservas se completan con los del otro. Su límite de crédito no cambia.
        </p>
      </div>

      <p
        v-if="lastError"
        class="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
        role="alert"
      >
        {{ lastError }}
      </p>

      <div class="mt-6 flex justify-end gap-3">
        <BtnApp variant="secondary" :disabled="isMerging" @click="close">Cancelar</BtnApp>
        <BtnApp
          variant="primary"
          :disabled="!canMerge"
          :loading="isMerging"
          loading-text="Fusionando…"
          @click="confirmMerge"
        >
          Fusionar
        </BtnApp>
      </div>
    </div>
  </div>
</template>
