<script setup lang="ts">
import type { ActivationRoutine } from '~/utils/valle/npcs'
import { routineSeconds } from '~/utils/valle/npcs'

/**
 * Rutina guiada de activación física: un paso a la vez con cuenta regresiva.
 * Se puede pausar, saltar un paso o terminar antes.
 */
interface Props {
  routine: ActivationRoutine
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** Cambió de paso: sirve para dar una señal sonora. */
  step: []
  done: []
}>()

type Phase = 'idle' | 'running' | 'paused' | 'done'

const phase = ref<Phase>('idle')
const stepIndex = ref(0)
const remaining = ref(0)
let timer: ReturnType<typeof setInterval> | null = null
/** Momento en que debe terminar el paso: así la cuenta no se atrasa si la pestaña se duerme. */
let endsAt = 0

const step = computed(() => props.routine.steps[stepIndex.value] ?? null)
const totalMinutes = computed(() => Math.round(routineSeconds(props.routine) / 60))
const clock = computed(() => {
  const seconds = Math.max(0, Math.ceil(remaining.value))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
})
const stepRatio = computed(() => (step.value ? 1 - remaining.value / step.value.seconds : 0))

const stopTimer = () => {
  if (timer) clearInterval(timer)
  timer = null
}

const startStep = (index: number) => {
  const next = props.routine.steps[index]
  if (!next) {
    stopTimer()
    phase.value = 'done'
    emit('done')
    return
  }
  stepIndex.value = index
  remaining.value = next.seconds
  endsAt = Date.now() + next.seconds * 1000
  emit('step')
}

const tick = () => {
  remaining.value = (endsAt - Date.now()) / 1000
  if (remaining.value <= 0) startStep(stepIndex.value + 1)
}

const run = () => {
  stopTimer()
  phase.value = 'running'
  timer = setInterval(tick, 250)
}

const start = () => {
  startStep(0)
  run()
}

const pause = () => {
  stopTimer()
  phase.value = 'paused'
}

const resume = () => {
  endsAt = Date.now() + remaining.value * 1000
  run()
}

const skip = () => {
  startStep(stepIndex.value + 1)
  if (phase.value === 'paused') endsAt = Date.now() + remaining.value * 1000
}

// Otra rutina: se vuelve al inicio.
watch(() => props.routine, () => {
  stopTimer()
  phase.value = 'idle'
  stepIndex.value = 0
})

onBeforeUnmount(stopTimer)
</script>

<template>
  <div class="rounded-2xl border border-rose-100 bg-rose-50/70 p-4">
    <div v-if="phase === 'idle'">
      <p class="text-sm font-semibold text-slate-800">{{ routine.name }} · {{ totalMinutes }} minutos</p>
      <ol class="mt-2 space-y-1 text-sm text-slate-600">
        <li v-for="(item, index) in routine.steps" :key="item.title" class="flex gap-2">
          <span aria-hidden="true">{{ item.emoji }}</span>
          <span>{{ index + 1 }}. {{ item.title }}</span>
        </li>
      </ol>
      <button
        type="button"
        class="mt-3 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
        @click="start"
      >
        Empezar la rutina
      </button>
    </div>

    <div v-else-if="phase === 'done'" class="text-center">
      <p class="text-3xl" aria-hidden="true">💪</p>
      <p class="mt-1 text-sm font-semibold text-slate-800" role="status">¡Rutina completa! Tu cuerpo te lo agradece.</p>
      <p class="mt-1 text-xs text-slate-500">Toma agua y vuelve en un par de horas por otra.</p>
      <button
        type="button"
        class="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        @click="start"
      >
        Repetir
      </button>
    </div>

    <div v-else-if="step">
      <p class="text-xs font-semibold uppercase tracking-wide text-rose-700">
        Paso {{ stepIndex + 1 }} de {{ routine.steps.length }}{{ phase === 'paused' ? ' · en pausa' : '' }}
      </p>
      <div class="mt-2 flex items-center gap-3">
        <span class="text-4xl leading-none" aria-hidden="true">{{ step.emoji }}</span>
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-slate-800" aria-live="polite">{{ step.title }}</p>
          <p class="text-sm text-slate-600">{{ step.how }}</p>
        </div>
        <p class="flex-shrink-0 text-2xl font-black tabular-nums text-rose-700" role="timer" :aria-label="`Quedan ${Math.ceil(remaining)} segundos`">
          {{ clock }}
        </p>
      </div>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-white" aria-hidden="true">
        <div class="h-full rounded-full bg-rose-500 transition-[width] duration-300 ease-linear" :style="{ width: `${Math.min(100, Math.max(0, stepRatio * 100))}%` }" />
      </div>
      <div class="mt-3 flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
          @click="phase === 'paused' ? resume() : pause()"
        >
          {{ phase === 'paused' ? 'Continuar' : 'Pausar' }}
        </button>
        <button
          type="button"
          class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          @click="skip"
        >
          {{ stepIndex === routine.steps.length - 1 ? 'Terminar' : 'Saltar paso' }}
        </button>
      </div>
    </div>
  </div>
</template>
