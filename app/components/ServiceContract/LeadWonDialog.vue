<script setup lang="ts">
/**
 * «¿Crear el servicio de este cliente?» (TRY-171). Se ofrece al ganar un lead, en la ficha y en el
 * tablero. Solo pregunta: el alta ocurre en `/admin/services/create?lead=<id>` y se puede omitir.
 */
interface Props {
  open: boolean
  leadName?: string
}

withDefaults(defineProps<Props>(), { leadName: '' })

const emit = defineEmits<{
  'confirm': []
  'cancel': []
}>()

const dialogRef = ref<HTMLElement | null>(null)

const onOpen = async () => {
  await nextTick()
  dialogRef.value?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') emit('cancel')
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
      @after-enter="onOpen"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center"
        @click.self="emit('cancel')"
        @keydown="onKeydown"
      >
        <div
          ref="dialogRef"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-lead-won-title"
          class="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        >
          <div class="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
              <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </span>
            <div class="min-w-0">
              <h2 id="service-lead-won-title" class="text-base font-semibold text-slate-800">¿Crear el servicio de este cliente?</h2>
              <p class="mt-0.5 truncate text-sm text-slate-500">
                Ganaste <span class="font-medium text-slate-700">«{{ leadName }}»</span>
              </p>
            </div>
          </div>

          <p class="px-5 py-4 text-sm text-slate-600">
            Registra su contrato con cobro recurrente. El cliente, el vendedor y el nombre ya vienen del lead;
            solo faltan el tipo, la vigencia y la tarifa. También puedes hacerlo después desde la ficha del lead.
          </p>

          <div class="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 sm:flex-row sm:justify-end">
            <BtnApp variant="ghost" @click="emit('cancel')">Ahora no</BtnApp>
            <BtnApp variant="primary" data-autofocus @click="emit('confirm')">Crear servicio</BtnApp>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
