<script setup lang="ts">
/**
 * «¿Crear el servicio de este cliente?» (TRY-171): aparece al ganar un lead. Siempre se puede omitir;
 * la ficha del lead conserva el botón «Crear servicio».
 */
import type { ServiceOfferLead } from '~/composables/useServiceOffer'

interface Props {
  lead: ServiceOfferLead | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: [options: { mute: boolean }]
}>()

const mute = ref(false)
const dialogRef = ref<HTMLElement | null>(null)

watch(() => props.lead, async (lead) => {
  if (!lead) return
  mute.value = false
  await nextTick()
  dialogRef.value?.querySelector<HTMLElement>('button')?.focus()
})

const skip = () => emit('close', { mute: mute.value })

const createService = async () => {
  const lead = props.lead
  if (!lead) return
  emit('close', { mute: mute.value })
  await navigateTo({ path: '/admin/services/create', query: { lead: lead.id } })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="lead"
      class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center"
      @click.self="skip"
      @keydown.esc="skip"
    >
      <div
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        aria-labelledby="service-offer-title"
        aria-describedby="service-offer-description"
        class="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div class="space-y-3 px-6 py-5">
          <h2 id="service-offer-title" class="text-lg font-semibold text-slate-800">
            ¿Crear el servicio de este cliente?
          </h2>
          <p id="service-offer-description" class="text-sm text-slate-500">
            Ganaste <span class="font-medium text-slate-700">«{{ lead.name }}»</span>. Si se cobra cada semana, mes o
            año, crea su contrato con los datos del lead y Flowbit generará las órdenes de cada periodo.
          </p>
          <label class="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
            <input
              v-model="mute"
              type="checkbox"
              class="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            >
            No volver a preguntar en este navegador
          </label>
        </div>
        <div class="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3 sm:flex-row sm:justify-end">
          <BtnApp variant="ghost" @click="skip">Ahora no</BtnApp>
          <BtnApp variant="primary" @click="createService">Crear servicio</BtnApp>
        </div>
      </div>
    </div>
  </Teleport>
</template>
