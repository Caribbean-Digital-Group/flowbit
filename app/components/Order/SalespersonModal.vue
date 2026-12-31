<script setup lang="ts">
/**
 * «Cambiar vendedor» de una venta (TRY-158), también si ya está confirmada.
 * Solo se ofrece a owner/admin; la base vuelve a validar el rol y el equipo.
 */
interface Props {
  modelValue: boolean
  orderId: string
  companyId: string
  currentId?: string | null
}

const props = withDefaults(defineProps<Props>(), { currentId: null })

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'changed': []
}>()

const { getCompanyMembers } = useMembership()
const { updateOrder } = useOrder()

const options = ref<{ value: string; label: string }[]>([])
const selectedId = ref('')
const isLoading = ref(false)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const canSave = computed(() => !!selectedId.value && selectedId.value !== props.currentId && !isSaving.value)

watch(() => props.modelValue, async (open) => {
  if (!open) return
  selectedId.value = props.currentId ?? ''
  errorMessage.value = null
  isLoading.value = true
  options.value = toSalespersonOptions(await getCompanyMembers(props.companyId, 'team'))
  isLoading.value = false
})

const close = () => {
  if (!isSaving.value) emit('update:modelValue', false)
}

const save = async () => {
  if (!canSave.value) return
  isSaving.value = true
  errorMessage.value = null
  const updated = await updateOrder(props.orderId, props.companyId, { salesperson_partner_id: selectedId.value })
  isSaving.value = false
  if (!updated) {
    errorMessage.value = 'No se pudo cambiar el vendedor. Revisa que siga en el equipo e intenta de nuevo.'
    return
  }
  emit('update:modelValue', false)
  emit('changed')
}
</script>

<template>
  <div
    v-if="modelValue"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="salesperson-modal-title"
    @click.self="close"
    @keydown.esc="close"
  >
    <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50">
      <h2 id="salesperson-modal-title" class="text-xl font-bold text-slate-800">
        Cambiar vendedor
      </h2>
      <p class="mt-1 text-sm text-slate-500">
        Lo cobrado de esta orden pasa a las metas de la persona que elijas, también en meses anteriores.
      </p>

      <p v-if="isLoading" class="mt-5 text-sm text-slate-500" role="status">Cargando el equipo…</p>
      <FormSelect
        v-else
        id="salesperson"
        v-model="selectedId"
        class="mt-5"
        label="Vendedor"
        placeholder="Selecciona…"
        :options="options"
      />

      <p
        v-if="errorMessage"
        class="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
        role="alert"
      >
        {{ errorMessage }}
      </p>

      <div class="mt-6 flex justify-end gap-3">
        <BtnApp variant="secondary" :disabled="isSaving" @click="close">Cancelar</BtnApp>
        <BtnApp variant="primary" :disabled="!canSave" :loading="isSaving" loading-text="Guardando…" @click="save">
          Guardar
        </BtnApp>
      </div>
    </div>
  </div>
</template>
