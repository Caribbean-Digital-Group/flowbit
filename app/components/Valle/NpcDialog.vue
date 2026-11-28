<script setup lang="ts">
import type { NpcLink, NpcTalk, ValleNpc } from '~/utils/valle/npcs'
import type { LocationId } from '~/utils/valle/types'

/**
 * Conversación con un personaje del mapa. Lo que dice lo arma la página con
 * `buildNpcTalk`; aquí solo se muestra y se emiten las acciones.
 */
interface Props {
  npc: ValleNpc
  talk: NpcTalk
}

defineProps<Props>()

const emit = defineEmits<{
  close: []
  /** Pedir otra respuesta al personaje. */
  more: []
  go: [location: LocationId]
  'routine-step': []
  'routine-done': []
}>()

const dialogRef = ref<HTMLElement | null>(null)

const follow = (link: NpcLink) => {
  if (link.location) emit('go', link.location)
  else if (link.route) void navigateTo(link.route)
}

const onKeyDown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
  dialogRef.value?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown, true))
</script>

<template>
  <div class="absolute inset-0 z-40 flex items-end justify-center sm:p-6">
    <div class="absolute inset-0 bg-slate-900/40" aria-hidden="true" @click="emit('close')" />
    <section
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      :aria-label="`Conversación con ${npc.name}`"
      tabindex="-1"
      class="relative flex max-h-[85dvh] w-full select-text flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl focus:outline-none sm:max-w-xl sm:rounded-3xl"
    >
      <header class="flex items-center gap-3 px-5 py-3 text-white" :style="{ backgroundColor: npc.color }">
        <span class="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-white/20">
          <ValleNpcPortrait :npc="npc.id" :size="48" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="truncate font-bold">{{ npc.name }}</h2>
          <p class="truncate text-sm text-white/85">{{ npc.role }}</p>
        </div>
        <button
          type="button"
          class="rounded-xl bg-white/15 p-2 hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          :aria-label="`Despedirse de ${npc.name}`"
          @click="emit('close')"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </header>

      <div class="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm text-slate-700" aria-live="polite">
        <p v-for="(line, index) in talk.lines" :key="`${index}-${line}`" :class="index === 0 ? 'text-base text-slate-900' : ''">
          {{ line }}
        </p>

        <ul v-if="talk.items.length" class="divide-y divide-slate-100 rounded-2xl border border-slate-100">
          <li v-for="item in talk.items" :key="`${item.title}-${item.subtitle}`">
            <component
              :is="item.route ? resolveComponent('NuxtLink') : 'div'"
              :to="item.route"
              class="flex items-center gap-3 px-3 py-2"
              :class="item.route ? 'transition-colors hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50' : ''"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium text-slate-800">{{ item.title }}</span>
                <span class="block truncate text-xs text-rose-600">{{ item.subtitle }}</span>
              </span>
              <span v-if="item.route" class="flex-shrink-0 text-slate-400" aria-hidden="true">→</span>
            </component>
          </li>
        </ul>

        <ValleActivationRoutine
          v-if="talk.routine"
          :routine="talk.routine"
          @step="emit('routine-step')"
          @done="emit('routine-done')"
        />
      </div>

      <footer class="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          v-if="talk.moreLabel"
          type="button"
          class="rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
          :style="{ backgroundColor: npc.color }"
          @click="emit('more')"
        >
          {{ talk.moreLabel }}
        </button>
        <button
          v-for="link in talk.links"
          :key="link.label"
          type="button"
          class="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          @click="follow(link)"
        >
          {{ link.label }}
        </button>
        <button
          type="button"
          class="ml-auto rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          @click="emit('close')"
        >
          Adiós
        </button>
      </footer>
    </section>
  </div>
</template>
