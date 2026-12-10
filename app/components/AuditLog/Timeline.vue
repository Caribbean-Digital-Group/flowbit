<script setup lang="ts">
import type { AuditEntry } from '~/utils/auditLog'

/**
 * Lista de cambios de la bitácora (TRY-24). Solo presenta: los datos llegan ya
 * interpretados por `toAuditEntry` (app/utils/auditLog.ts).
 */
interface Props {
  entries: AuditEntry[]
  /** Muestra el tipo y nombre del registro (vista de toda la empresa). */
  showRecord?: boolean
  emptyText?: string
}

const props = withDefaults(defineProps<Props>(), {
  showRecord: false,
  emptyText: 'Sin cambios registrados.'
})

const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const formatDate = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}

const expanded = ref<Set<string>>(new Set())
const toggle = (id: string) => {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

const VISIBLE_CHANGES = 4
const visibleChanges = (entry: AuditEntry) =>
  expanded.value.has(entry.id) ? entry.changes : entry.changes.slice(0, VISIBLE_CHANGES)

const actionClasses: Record<AuditEntry['action'], string> = {
  insert: 'bg-emerald-100 text-emerald-700',
  update: 'bg-indigo-100 text-indigo-700',
  delete: 'bg-rose-100 text-rose-700'
}
</script>

<template>
  <div>
    <p v-if="props.entries.length === 0" class="text-sm text-slate-500 py-6 text-center">
      {{ props.emptyText }}
    </p>

    <ol v-else class="relative border-s border-slate-200 ms-3 space-y-6">
      <li v-for="entry in props.entries" :key="entry.id" class="ms-6">
        <span
          class="absolute -start-3 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white"
          :class="actionClasses[entry.action]"
          aria-hidden="true"
        >
          <svg v-if="entry.action === 'insert'" class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4" />
          </svg>
          <svg v-else-if="entry.action === 'delete'" class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <svg v-else class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.232 5.232l3.536 3.536M9 13l6.232-6.232a2.5 2.5 0 113.536 3.536L12.536 16.5H9V13z" />
          </svg>
        </span>

        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span class="font-semibold text-slate-800">{{ entry.actorName }}</span>
          <span class="text-slate-600">{{ entry.actionLabel.toLowerCase() }}</span>
          <template v-if="props.showRecord">
            <span class="text-slate-500">{{ entry.tableLabel }}</span>
            <NuxtLink
              v-if="entry.recordRoute"
              :to="entry.recordRoute"
              class="font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              {{ entry.recordLabel || 'Ver registro' }}
            </NuxtLink>
            <span v-else-if="entry.recordLabel" class="font-medium text-slate-700">{{ entry.recordLabel }}</span>
          </template>
          <span v-if="entry.isSystem" class="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
            automático
          </span>
        </div>
        <time class="block text-xs text-slate-400 mt-0.5" :datetime="entry.createdAt">
          {{ formatDate(entry.createdAt) }}
        </time>

        <ul v-if="entry.changes.length > 0" class="mt-2 space-y-1 text-sm">
          <li
            v-for="change in visibleChanges(entry)"
            :key="change.field"
            class="flex flex-wrap items-baseline gap-x-2 rounded-lg bg-slate-50 px-3 py-1.5"
          >
            <span class="font-medium text-slate-700">{{ change.label }}</span>
            <template v-if="change.redacted">
              <span class="text-slate-500 italic">cambió (dato protegido)</span>
            </template>
            <template v-else-if="entry.action === 'delete'">
              <span class="text-slate-500 break-all">{{ change.oldValue }}</span>
            </template>
            <template v-else>
              <span class="text-slate-400 line-through break-all">{{ change.oldValue }}</span>
              <span class="text-slate-400" aria-hidden="true">→</span>
              <span class="sr-only">cambió a</span>
              <span class="text-slate-800 break-all">{{ change.newValue }}</span>
            </template>
          </li>
        </ul>
        <button
          v-if="entry.changes.length > VISIBLE_CHANGES"
          type="button"
          class="mt-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
          @click="toggle(entry.id)"
        >
          {{ expanded.has(entry.id) ? 'Ver menos' : `Ver ${entry.changes.length - VISIBLE_CHANGES} cambios más` }}
        </button>
      </li>
    </ol>
  </div>
</template>
