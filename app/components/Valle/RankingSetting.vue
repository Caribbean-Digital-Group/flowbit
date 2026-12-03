<script setup lang="ts">
/**
 * Ajuste de Valle Bit en Configuración: mostrar u ocultar el ranking del equipo.
 * Solo lo cambia el owner; la base lo valida en `valle_set_ranking_enabled`.
 */
interface Props {
  companyId: string
}

const props = defineProps<Props>()

const { getProgress, setRankingEnabled, isUnavailable } = useValleProgress()

const enabled = ref(true)
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const load = async () => {
  isLoading.value = true
  errorMessage.value = null
  enabled.value = (await getProgress(props.companyId)).ranking_enabled
  isLoading.value = false
}

const toggle = async () => {
  if (isSaving.value) return
  const next = !enabled.value
  isSaving.value = true
  errorMessage.value = await setRankingEnabled(props.companyId, next)
  if (!errorMessage.value) enabled.value = next
  isSaving.value = false
}

watch(() => props.companyId, load, { immediate: true })
</script>

<template>
  <div
    v-if="!isLoading && !isUnavailable"
    class="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/50 p-6 sm:p-8"
  >
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 flex-1">
        <h2 class="text-base font-semibold text-slate-800">Valle Bit: ranking del equipo</h2>
        <p class="mt-1 text-sm text-slate-500">
          Muestra a todo el equipo la tabla de posiciones por experiencia ganada. Si lo ocultas, cada persona ve solo su propio avance.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        :aria-checked="enabled"
        aria-label="Mostrar el ranking del equipo en Valle Bit"
        class="relative h-7 w-12 flex-shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60"
        :class="enabled ? 'bg-indigo-600' : 'bg-slate-300'"
        :disabled="isSaving"
        @click="toggle"
      >
        <span
          class="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
          :class="enabled ? 'translate-x-5' : ''"
        />
      </button>
    </div>
    <p class="mt-3 text-sm font-medium" :class="enabled ? 'text-emerald-600' : 'text-slate-500'">
      {{ enabled ? 'El ranking está visible para el equipo.' : 'El ranking está oculto.' }}
    </p>
    <p v-if="errorMessage" class="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
  </div>
</template>
