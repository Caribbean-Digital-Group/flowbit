<script setup lang="ts">
import type { Lesson, LocationLearning } from '~/utils/valle/learning'
import { BADGE_TIERS, LESSON_XP, badgeThresholds } from '~/utils/valle/learning'

/** Lecciones del manual que se aprenden en un lugar, con su avance e insignias. */
interface Props {
  locationName: string
  learning: LocationLearning
  lessons: Lesson[]
  /** Ids de las lecciones ya aprendidas. */
  completed: string[]
}

const props = defineProps<Props>()

const emit = defineEmits<{ open: [lesson: Lesson] }>()

const TIERS = ['bronze', 'silver', 'gold'] as const
const ORDER = { none: 0, bronze: 1, silver: 2, gold: 3 } as const

const thresholds = computed(() => badgeThresholds(props.learning.total))
const isDone = (lesson: Lesson): boolean => props.completed.includes(lesson.id)
const hasTier = (tier: typeof TIERS[number]): boolean => ORDER[props.learning.tier] >= ORDER[tier]

const headline = computed(() => {
  const { nextTier, toNext, done, total } = props.learning
  if (!nextTier) return `¡Insignia de oro! Dominas ${props.locationName}.`
  const lessons = toNext === 1 ? '1 lección' : `${toNext} lecciones`
  return done === 0
    ? `Aprende ${lessons} para tu primera insignia (${total} en total).`
    : `Te ${toNext === 1 ? 'falta' : 'faltan'} ${lessons} para la insignia de ${BADGE_TIERS[nextTier].label.toLowerCase()}.`
})
</script>

<template>
  <div v-if="learning.total > 0" class="rounded-2xl border border-sky-100 bg-sky-50/60 p-4">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 class="text-sm font-semibold text-slate-800">📘 Aprende en este lugar</h3>
        <p class="mt-0.5 text-xs text-slate-600">{{ headline }}</p>
      </div>
      <ul class="flex flex-shrink-0 gap-1" :aria-label="`Insignias de ${locationName}`">
        <li
          v-for="tier in TIERS"
          :key="tier"
          class="flex h-9 w-9 items-center justify-center rounded-xl text-xl"
          :class="hasTier(tier) ? 'bg-white shadow' : 'bg-white/50 opacity-40 grayscale'"
          :title="`${BADGE_TIERS[tier].label}: ${thresholds[tier]} ${thresholds[tier] === 1 ? 'lección' : 'lecciones'}`"
        >
          <span aria-hidden="true">{{ BADGE_TIERS[tier].emoji }}</span>
          <span class="sr-only">
            Insignia de {{ BADGE_TIERS[tier].label }}, {{ hasTier(tier) ? 'ganada' : `se gana con ${thresholds[tier]} lecciones` }}
          </span>
        </li>
      </ul>
    </div>

    <div
      class="mt-3 h-2 overflow-hidden rounded-full bg-white"
      role="progressbar"
      :aria-valuenow="learning.done"
      aria-valuemin="0"
      :aria-valuemax="learning.total"
      :aria-label="`Lecciones aprendidas en ${locationName}`"
    >
      <div class="h-full rounded-full bg-sky-500 transition-all duration-500" :style="{ width: `${Math.round(learning.ratio * 100)}%` }" />
    </div>
    <p class="mt-1 text-[11px] tabular-nums text-slate-500">{{ learning.done }} de {{ learning.total }} lecciones</p>

    <ul class="mt-3 space-y-1.5">
      <li v-for="lesson in lessons" :key="lesson.id">
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left shadow-sm transition-colors hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          @click="emit('open', lesson)"
        >
          <span
            class="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold"
            :class="isDone(lesson) ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 text-transparent'"
            aria-hidden="true"
          >✓</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-800">{{ lesson.title }}</span>
            <span class="block truncate text-xs text-slate-500">{{ lesson.blurb }}</span>
          </span>
          <span
            class="flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
            :class="isDone(lesson) ? 'bg-emerald-50 text-emerald-700' : 'bg-violet-100 text-violet-700'"
          >
            {{ isDone(lesson) ? 'Aprendida' : `+${LESSON_XP} XP` }}
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
