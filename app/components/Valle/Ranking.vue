<script setup lang="ts">
import type { RankingEntry, RankingPeriod } from '~/utils/valle/progress'
import { RANKING_PERIODS } from '~/utils/valle/progress'
import { DEFAULT_AVATAR } from '~/utils/valle/avatar'

/** Tabla de posiciones del equipo por experiencia ganada en el periodo. */
interface Props {
  entries: RankingEntry[]
  loading?: boolean
  /** `false` si el owner ocultó el ranking: solo se ve la posición propia. */
  enabled?: boolean
  /** Muestra el acceso al ajuste (solo owner). */
  canConfigure?: boolean
}

withDefaults(defineProps<Props>(), { loading: false, enabled: true, canConfigure: false })

const period = defineModel<RankingPeriod>('period', { default: 'week' })

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' }
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between gap-2">
      <h3 class="text-sm font-semibold text-slate-800">{{ enabled ? 'Ranking del equipo' : 'Tu experiencia' }}</h3>
      <div class="flex rounded-xl bg-slate-100 p-0.5" role="group" aria-label="Periodo del ranking">
        <button
          v-for="option in RANKING_PERIODS"
          :key="option.value"
          type="button"
          class="rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          :class="period === option.value ? 'bg-white text-indigo-700 shadow' : 'text-slate-500 hover:text-slate-700'"
          :aria-pressed="period === option.value"
          @click="period = option.value"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <p v-if="!enabled" class="mb-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
      El ranking del equipo está oculto en esta empresa. Solo ves tu propia experiencia.
    </p>

    <p v-if="loading && !entries.length" class="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">Calculando posiciones…</p>
    <p v-else-if="!entries.length" class="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
      Aún nadie ha ganado experiencia en este periodo. Completa una tarea o cumple una misión para estrenar la tabla.
    </p>
    <ol v-else class="divide-y divide-slate-100 rounded-2xl border border-slate-100">
      <li
        v-for="entry in entries"
        :key="entry.partnerId"
        class="flex items-center gap-3 px-3 py-2"
        :class="entry.isMe ? 'bg-indigo-50' : ''"
      >
        <span class="w-7 flex-shrink-0 text-center text-sm font-bold tabular-nums text-slate-500">
          <span v-if="enabled && MEDALS[entry.position] && entry.xp > 0" :aria-label="`Lugar ${entry.position}`">{{ MEDALS[entry.position] }}</span>
          <span v-else-if="enabled">{{ entry.position }}</span>
        </span>
        <span class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-sky-100 to-emerald-100">
          <ValleAvatarPreview :config="entry.avatar ?? DEFAULT_AVATAR" :size="32" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium text-slate-800">
            {{ entry.name }}<span v-if="entry.isMe" class="font-normal text-indigo-600"> (tú)</span>
          </span>
          <span class="block text-xs text-slate-500">Nivel {{ entry.level }}</span>
        </span>
        <span class="flex-shrink-0 text-sm font-bold tabular-nums text-violet-700">{{ entry.xp.toLocaleString('es-MX') }} XP</span>
      </li>
    </ol>

    <NuxtLink
      v-if="canConfigure"
      to="/admin/settings"
      class="mt-2 inline-block text-xs font-semibold text-slate-500 hover:text-indigo-700 hover:underline focus:outline-none focus-visible:underline"
    >
      {{ enabled ? 'Ocultar el ranking en Configuración' : 'Mostrar el ranking en Configuración' }}
    </NuxtLink>
  </div>
</template>
