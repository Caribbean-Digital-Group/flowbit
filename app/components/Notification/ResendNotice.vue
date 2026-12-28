<script setup lang="ts">
import type { TestEmailResult } from '~/composables/useNotificationSettings'

/** Resultado de «Reenviar notificación» en el detalle de un registro (TRY-106). */
interface Props {
  result: TestEmailResult | null
}

const props = withDefaults(defineProps<Props>(), {})

const emit = defineEmits<{
  dismiss: []
}>()

const tone = computed(() => {
  switch (props.result?.status) {
    case 'sent': return 'border-emerald-100 bg-emerald-50 text-emerald-800'
    case 'queued':
    case 'retry': return 'border-indigo-100 bg-indigo-50 text-indigo-800'
    default: return 'border-red-100 bg-red-50 text-red-700'
  }
})
</script>

<template>
  <div
    v-if="result"
    class="mb-6 flex items-start justify-between gap-4 rounded-2xl border px-6 py-4"
    :class="tone"
    role="status"
  >
    <div class="flex items-start gap-3">
      <svg class="mt-0.5 h-5 w-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
      <p class="text-sm">{{ result.message }}</p>
    </div>
    <button
      type="button"
      class="rounded-lg p-1 opacity-70 transition hover:opacity-100"
      aria-label="Cerrar aviso"
      @click="emit('dismiss')"
    >
      <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
</template>
