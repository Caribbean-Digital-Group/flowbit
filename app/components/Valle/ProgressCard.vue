<script setup lang="ts">
import type { Achievement, LevelInfo, ValleProgress } from '~/utils/valle/progress'
import { XP_KIND_LABELS, XP_RULES } from '~/utils/valle/progress'

/** Progreso de la persona en la empresa: nivel, experiencia, logros y actividad reciente. */
interface Props {
  progress: ValleProgress
  level: LevelInfo
  achievements: Achievement[]
  /** La migración de progresión aún no está aplicada. */
  unavailable?: boolean
}

const props = withDefaults(defineProps<Props>(), { unavailable: false })

const unlockedCount = computed(() => props.achievements.filter(a => a.unlocked).length)
const capReached = computed(() => props.progress.xp_today >= props.progress.daily_cap)

const formatWhen = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(date)
}
</script>

<template>
  <div class="space-y-5">
    <p v-if="unavailable" class="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
      La experiencia y los logros aún no están disponibles en esta empresa.
    </p>

    <template v-else>
      <div class="rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-600 to-fuchsia-600 p-4 text-white">
        <div class="flex items-center gap-3">
          <div class="flex h-14 w-14 flex-shrink-0 flex-col items-center justify-center rounded-2xl bg-white/20">
            <span class="text-[10px] font-semibold uppercase leading-none">Nivel</span>
            <span class="text-2xl font-black leading-none tabular-nums">{{ level.level }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate font-bold">{{ level.title }}</p>
            <p class="text-sm text-white/85 tabular-nums">{{ progress.xp.toLocaleString('es-MX') }} XP en total</p>
          </div>
        </div>
        <div
          class="mt-3 h-2.5 overflow-hidden rounded-full bg-white/25"
          role="progressbar"
          :aria-valuenow="level.current"
          aria-valuemin="0"
          :aria-valuemax="level.span"
          :aria-label="`Avance al nivel ${level.level + 1}`"
        >
          <div class="h-full rounded-full bg-white transition-all duration-500" :style="{ width: `${Math.round(level.ratio * 100)}%` }" />
        </div>
        <p class="mt-1.5 text-xs text-white/85 tabular-nums">
          Faltan {{ level.remaining.toLocaleString('es-MX') }} XP para el nivel {{ level.level + 1 }}
        </p>
      </div>

      <p class="text-xs text-slate-500 tabular-nums">
        Hoy: {{ progress.xp_today }} de {{ progress.daily_cap }} XP.
        <span v-if="capReached" class="font-semibold text-amber-700">Llegaste al tope de hoy; mañana sigues sumando.</span>
      </p>

      <div>
        <h3 class="mb-2 text-sm font-semibold text-slate-800">
          Logros <span class="font-normal text-slate-500">({{ unlockedCount }} de {{ achievements.length }})</span>
        </h3>
        <ul class="grid grid-cols-2 gap-2">
          <li
            v-for="achievement in achievements"
            :key="achievement.key"
            class="flex items-start gap-2 rounded-xl border px-2.5 py-2"
            :class="achievement.unlocked ? 'border-amber-200 bg-amber-50' : 'border-slate-100 bg-slate-50'"
          >
            <span class="text-xl leading-none" :class="achievement.unlocked ? '' : 'opacity-30 grayscale'" aria-hidden="true">
              {{ achievement.emoji }}
            </span>
            <span class="min-w-0">
              <span class="block text-xs font-semibold" :class="achievement.unlocked ? 'text-slate-800' : 'text-slate-500'">
                {{ achievement.title }}
                <span class="sr-only">{{ achievement.unlocked ? '(desbloqueado)' : '(por desbloquear)' }}</span>
              </span>
              <span class="block text-[11px] leading-snug text-slate-500">{{ achievement.description }}</span>
            </span>
          </li>
        </ul>
      </div>

      <div v-if="progress.recent.length">
        <h3 class="mb-2 text-sm font-semibold text-slate-800">Experiencia reciente</h3>
        <ul class="divide-y divide-slate-100 rounded-2xl border border-slate-100">
          <li v-for="(event, index) in progress.recent" :key="`${event.at}-${index}`" class="flex items-center gap-3 px-3 py-2">
            <span class="text-lg leading-none" aria-hidden="true">{{ XP_KIND_LABELS[event.kind].emoji }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm text-slate-800">{{ event.label || XP_KIND_LABELS[event.kind].label }}</span>
              <span class="block text-xs text-slate-500">
                {{ XP_KIND_LABELS[event.kind].label }} · {{ formatWhen(event.at) }}<template v-if="event.on_time"> · a tiempo</template>
              </span>
            </span>
            <span class="flex-shrink-0 text-sm font-bold tabular-nums text-violet-700">+{{ event.xp }}</span>
          </li>
        </ul>
      </div>

      <details class="rounded-2xl bg-slate-50 px-4 py-3">
        <summary class="cursor-pointer text-sm font-semibold text-slate-800">¿Cómo gano experiencia?</summary>
        <ul class="mt-2 space-y-1.5 text-sm text-slate-600">
          <li v-for="rule in XP_RULES" :key="rule.text" class="flex gap-2">
            <span aria-hidden="true">{{ rule.emoji }}</span>
            <span class="flex-1">{{ rule.text }}</span>
            <span class="flex-shrink-0 font-semibold tabular-nums text-slate-800">{{ rule.xp }} XP</span>
          </li>
        </ul>
        <p class="mt-2 text-xs text-slate-500">
          Cada elemento cuenta una sola vez y hay un tope de {{ progress.daily_cap }} XP al día. La experiencia la registra el sistema: nadie puede editarla.
        </p>
      </details>
    </template>
  </div>
</template>
