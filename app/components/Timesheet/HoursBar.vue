<script setup lang="ts">
import { formatLoggedHours, hoursProgress } from '~/utils/timesheet'

interface Props {
  logged: number | null
  estimated: number | null
  /** Versión de una línea, para tablas. */
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  compact: false
})

const progress = computed(() => hoursProgress(props.logged, props.estimated))

const barClass = computed(() => {
  switch (progress.value.status) {
    case 'over': return 'bg-red-500'
    case 'warning': return 'bg-amber-500'
    case 'ok': return 'bg-emerald-500'
    default: return 'bg-slate-300'
  }
})

const caption = computed(() => {
  const p = progress.value
  if (p.status === 'no_estimate') return 'Sin horas estimadas'
  if (p.status === 'over') return `${formatLoggedHours(p.overrun)} por encima de lo estimado`
  return `Quedan ${formatLoggedHours(p.remaining)} de lo estimado`
})
</script>

<template>
  <div v-if="compact" class="min-w-28">
    <div class="flex items-baseline justify-end gap-1 text-xs tabular-nums">
      <span class="font-semibold text-slate-800">{{ formatLoggedHours(progress.logged) }}</span>
      <span class="text-slate-400">/ {{ progress.estimated > 0 ? formatLoggedHours(progress.estimated) : '—' }}</span>
    </div>
    <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div class="h-full rounded-full transition-all" :class="barClass" :style="{ width: `${progress.barPercent}%` }" />
    </div>
  </div>

  <div v-else>
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="text-sm text-slate-500">
        <span class="text-xl font-bold text-slate-800 tabular-nums">{{ formatLoggedHours(progress.logged) }}</span>
        registradas
        <template v-if="progress.estimated > 0">
          de <span class="font-semibold text-slate-700 tabular-nums">{{ formatLoggedHours(progress.estimated) }}</span> estimadas
        </template>
      </p>
      <span
        v-if="progress.percent !== null"
        class="text-sm font-semibold tabular-nums"
        :class="progress.status === 'over' ? 'text-red-600' : progress.status === 'warning' ? 'text-amber-600' : 'text-emerald-600'"
      >
        {{ progress.percent }} %
      </span>
    </div>
    <div class="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div class="h-full rounded-full transition-all" :class="barClass" :style="{ width: `${progress.barPercent}%` }" />
    </div>
    <p class="mt-1 text-xs text-slate-500">
      {{ caption }}
    </p>
  </div>
</template>
