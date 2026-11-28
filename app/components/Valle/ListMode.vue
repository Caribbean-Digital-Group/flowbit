<script setup lang="ts">
import type { LocationSummary } from '~/utils/valle/summary'
import type { LocationId, ValleLocation } from '~/utils/valle/types'
import type { LocationAlert } from '~/utils/valle/progress'
import { alertLabel } from '~/utils/valle/progress'

/**
 * Modo lista: las mismas ubicaciones del mapa como tarjetas, sin canvas.
 * Para lector de pantalla, movimiento reducido o equipos lentos.
 */
interface Props {
  locations: ValleLocation[]
  summaries: Record<LocationId, LocationSummary>
  alerts?: Partial<Record<LocationId, LocationAlert>>
  /** Lugares sin acceso, con su motivo. */
  locks?: Partial<Record<LocationId, string>>
  /** Avance de lecciones por lugar, ya redactado («🥈 5 de 8 lecciones»). */
  learning?: Partial<Record<LocationId, string>>
}

withDefaults(defineProps<Props>(), { alerts: () => ({}), locks: () => ({}), learning: () => ({}) })

const emit = defineEmits<{ open: [id: LocationId] }>()
</script>

<template>
  <div class="absolute inset-0 overflow-y-auto bg-gradient-to-b from-emerald-700 to-emerald-900 px-3 pb-10 pt-32 sm:px-6">
    <h2 class="sr-only">Lugares de Valle Bit</h2>
    <ul class="mx-auto grid max-w-5xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="location in locations" :key="location.id">
        <button
          type="button"
          class="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white text-left shadow-lg transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          @click="emit('open', location.id)"
        >
          <span class="flex items-center gap-3 px-4 py-3 text-white" :style="{ backgroundColor: location.roofColor }">
            <span class="text-2xl leading-none" aria-hidden="true">{{ location.emoji }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ location.name }}</span>
              <span class="block truncate text-xs text-white/85">{{ location.moduleLabel }}</span>
            </span>
            <span
              v-if="locks[location.id]"
              class="flex h-6 flex-shrink-0 items-center gap-1 rounded-full bg-black/25 px-2 text-xs font-semibold"
            >
              <span aria-hidden="true">🔒</span> Sin acceso
            </span>
            <span
              v-else-if="alerts[location.id]"
              class="flex h-6 min-w-6 flex-shrink-0 items-center justify-center rounded-full bg-white px-1.5 text-xs font-bold text-rose-600"
            >
              {{ alertLabel(alerts[location.id]!) }}
              <span class="sr-only">pendientes</span>
            </span>
          </span>
          <span class="flex-1 px-4 py-3 text-sm text-slate-600">{{ locks[location.id] ?? summaries[location.id].liveLine }}</span>
          <span v-if="learning[location.id]" class="border-t border-slate-100 px-4 py-2 text-xs font-medium text-sky-700">
            {{ learning[location.id] }}
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
