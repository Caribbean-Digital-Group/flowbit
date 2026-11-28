<script setup lang="ts">
import type { LearningTotals, LocationLearning } from '~/utils/valle/learning'
import { BADGE_TIERS, MASTER_BADGE } from '~/utils/valle/learning'
import type { LocationId, ValleLocation } from '~/utils/valle/types'

/** Vitrina de insignias de aprendizaje: una por lugar del mapa, más la final. */
interface Props {
  locations: ValleLocation[]
  learning: Record<LocationId, LocationLearning>
  totals: LearningTotals
}

defineProps<Props>()

const emit = defineEmits<{ go: [id: LocationId] }>()
</script>

<template>
  <div>
    <h3 class="mb-1 text-sm font-semibold text-slate-800">
      Insignias de aprendizaje
      <span class="font-normal text-slate-500">({{ totals.done }} de {{ totals.lessons }} lecciones)</span>
    </h3>
    <p class="mb-2 text-xs text-slate-500">
      Aprende las lecciones de cada lugar para ganar su insignia de bronce, plata y oro.
    </p>

    <div
      class="mb-2 flex items-center gap-3 rounded-xl border px-3 py-2"
      :class="totals.isMaster ? 'border-amber-200 bg-amber-50' : 'border-slate-100 bg-slate-50'"
    >
      <span class="text-2xl leading-none" :class="totals.isMaster ? '' : 'opacity-30 grayscale'" aria-hidden="true">{{ MASTER_BADGE.emoji }}</span>
      <span class="min-w-0">
        <span class="block text-xs font-semibold" :class="totals.isMaster ? 'text-slate-800' : 'text-slate-500'">
          {{ MASTER_BADGE.title }}
          <span class="sr-only">{{ totals.isMaster ? '(ganada)' : '(por ganar)' }}</span>
        </span>
        <span class="block text-[11px] text-slate-500">{{ MASTER_BADGE.description }} Llevas {{ totals.gold }} de oro.</span>
      </span>
    </div>

    <ul class="grid grid-cols-2 gap-2">
      <li v-for="location in locations" :key="location.id">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          :class="learning[location.id].tier === 'none' ? 'border-slate-100 bg-slate-50' : 'border-amber-200 bg-amber-50'"
          :aria-label="`${location.name}: ${learning[location.id].done} de ${learning[location.id].total} lecciones${learning[location.id].tier === 'none' ? '' : `, insignia de ${BADGE_TIERS[learning[location.id].tier as 'bronze'].label}`}. Ir a aprender.`"
          @click="emit('go', location.id)"
        >
          <span class="text-xl leading-none" aria-hidden="true">
            {{ learning[location.id].tier === 'none' ? location.emoji : BADGE_TIERS[learning[location.id].tier as 'bronze'].emoji }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-semibold text-slate-800">{{ location.name }}</span>
            <span class="mt-1 block h-1.5 overflow-hidden rounded-full bg-white">
              <span class="block h-full rounded-full bg-sky-500" :style="{ width: `${Math.round(learning[location.id].ratio * 100)}%` }" />
            </span>
            <span class="mt-0.5 block text-[10px] tabular-nums text-slate-500">
              {{ learning[location.id].done }}/{{ learning[location.id].total }}
            </span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
