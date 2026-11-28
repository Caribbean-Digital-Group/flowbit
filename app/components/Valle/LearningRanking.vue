<script setup lang="ts">
import type { LearningRankingEntry } from '~/utils/valle/learning'
import { MASTER_BADGE } from '~/utils/valle/learning'
import { DEFAULT_AVATAR } from '~/utils/valle/avatar'

/** Tabla de posiciones del equipo por lecciones aprendidas e insignias. */
interface Props {
  entries: LearningRankingEntry[]
  loading?: boolean
  /** `false` si el owner ocultó los rankings: solo se ve el avance propio. */
  enabled?: boolean
}

withDefaults(defineProps<Props>(), { loading: false, enabled: true })

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' }
</script>

<template>
  <div>
    <h3 class="mb-2 text-sm font-semibold text-slate-800">{{ enabled ? 'Ranking de aprendizaje' : 'Tu aprendizaje' }}</h3>
    <p v-if="loading && !entries.length" class="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">Contando lecciones…</p>
    <p v-else-if="!entries.length" class="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
      Aún nadie ha aprendido una lección. Entra a cualquier lugar y estrena la tabla.
    </p>
    <ol v-else class="divide-y divide-slate-100 rounded-2xl border border-slate-100">
      <li
        v-for="entry in entries"
        :key="entry.partnerId"
        class="flex items-center gap-3 px-3 py-2"
        :class="entry.isMe ? 'bg-sky-50' : ''"
      >
        <span class="w-7 flex-shrink-0 text-center text-sm font-bold tabular-nums text-slate-500">
          <span v-if="enabled && MEDALS[entry.position] && entry.lessons > 0" :aria-label="`Lugar ${entry.position}`">{{ MEDALS[entry.position] }}</span>
          <span v-else-if="enabled">{{ entry.position }}</span>
        </span>
        <span class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-sky-100 to-emerald-100">
          <ValleAvatarPreview :config="entry.avatar ?? DEFAULT_AVATAR" :size="32" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium text-slate-800">
            {{ entry.name }}<span v-if="entry.isMe" class="font-normal text-sky-700"> (tú)</span>
            <span v-if="entry.isMaster" :title="MASTER_BADGE.title" aria-hidden="true"> {{ MASTER_BADGE.emoji }}</span>
          </span>
          <span class="block text-xs text-slate-500">
            {{ entry.badges }} {{ entry.badges === 1 ? 'insignia' : 'insignias' }} · {{ entry.gold }} de oro
          </span>
        </span>
        <span class="flex-shrink-0 text-sm font-bold tabular-nums text-sky-700">
          {{ entry.lessons }} {{ entry.lessons === 1 ? 'lección' : 'lecciones' }}
        </span>
      </li>
    </ol>
  </div>
</template>
