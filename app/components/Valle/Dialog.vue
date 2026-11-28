<script setup lang="ts">
/**
 * Diálogo modal de Valle Bit para formularios y confirmaciones.
 * Se dibuja sobre el panel del lugar; Esc y el fondo lo cierran.
 */
interface Props {
  title: string
  confirmLabel?: string
  cancelLabel?: string
  /** Estilo del botón principal. */
  tone?: 'primary' | 'danger'
  busy?: boolean
  /** Mensaje de error a mostrar sobre los botones. */
  error?: string | null
}

const props = withDefaults(defineProps<Props>(), {
  confirmLabel: 'Guardar',
  cancelLabel: 'Cancelar',
  tone: 'primary',
  busy: false,
  error: null
})

const emit = defineEmits<{
  confirm: []
  close: []
}>()

const dialogRef = ref<HTMLElement | null>(null)

const onKeyDown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  // Marca el evento para que el panel de abajo no se cierre también.
  event.preventDefault()
  if (!props.busy) emit('close')
}

onMounted(() => {
  // Captura: debe correr antes que el listener del panel del lugar.
  window.addEventListener('keydown', onKeyDown, true)
  const first = dialogRef.value?.querySelector<HTMLElement>('input, textarea, select')
  ;(first ?? dialogRef.value)?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown, true))
</script>

<template>
  <div class="absolute inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
    <div class="absolute inset-0 bg-slate-900/60" aria-hidden="true" @click="!busy && emit('close')" />
    <form
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      tabindex="-1"
      class="relative flex max-h-[90dvh] w-full select-text flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl focus:outline-none sm:max-w-md sm:rounded-3xl"
      @submit.prevent="emit('confirm')"
    >
      <h2 class="border-b border-slate-100 px-5 py-4 text-lg font-bold text-slate-800">{{ title }}</h2>
      <div class="flex-1 overflow-y-auto px-5 py-4">
        <slot />
      </div>
      <div class="space-y-3 border-t border-slate-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p v-if="error" class="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{{ error }}</p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
            :disabled="busy"
            @click="emit('close')"
          >
            {{ cancelLabel }}
          </button>
          <button
            type="submit"
            class="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            :class="tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500' : 'bg-indigo-600 hover:bg-indigo-700 focus-visible:ring-indigo-500'"
            :disabled="busy"
          >
            {{ busy ? 'Un momento…' : confirmLabel }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>
