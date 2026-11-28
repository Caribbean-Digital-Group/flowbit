<script lang="ts">
export type { MissionFormData } from '~/utils/valle/missions'
export { createEmptyMissionForm } from '~/utils/valle/missions'
</script>

<script setup lang="ts">
import type { MissionFormData } from '~/utils/valle/missions'
import {
  MISSION_DESCRIPTION_MAX,
  MISSION_DIFFICULTIES,
  MISSION_TITLE_MAX,
  createEmptyMissionForm
} from '~/utils/valle/missions'

/** Formulario de misión: título, descripción, responsable, fecha límite y dificultad. */
interface AssigneeOption {
  value: string
  label: string
}

interface Props {
  assignees: AssigneeOption[]
  readonly?: boolean
}

withDefaults(defineProps<Props>(), { readonly: false })

const model = defineModel<MissionFormData>({ default: () => createEmptyMissionForm() })

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50 disabled:text-slate-500'
</script>

<template>
  <div class="space-y-4">
    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Título</span>
      <input
        v-model="model.title"
        type="text"
        :class="inputClass"
        :maxlength="MISSION_TITLE_MAX"
        :disabled="readonly"
        placeholder="Ej. Hacer el inventario físico de la bodega"
        required
      >
    </label>

    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Descripción <span class="font-normal text-slate-400">(opcional)</span></span>
      <textarea
        v-model="model.description"
        rows="3"
        :class="inputClass"
        :maxlength="MISSION_DESCRIPTION_MAX"
        :disabled="readonly"
        placeholder="Qué hay que lograr y cómo se sabe que quedó listo"
      />
    </label>

    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Responsable</span>
      <select v-model="model.assigneePartnerId" :class="inputClass" :disabled="readonly">
        <option value="">Abierta al equipo (cualquiera puede cumplirla)</option>
        <option v-for="option in assignees" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </label>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label class="block">
        <span class="mb-1 block text-sm font-semibold text-slate-800">Fecha límite <span class="font-normal text-slate-400">(opcional)</span></span>
        <input v-model="model.dueDate" type="date" :class="inputClass" :disabled="readonly">
      </label>

      <fieldset>
        <legend class="mb-1 block text-sm font-semibold text-slate-800">Dificultad</legend>
        <div class="flex gap-1.5">
          <button
            v-for="option in MISSION_DIFFICULTIES"
            :key="option.value"
            type="button"
            class="flex-1 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
            :class="model.difficulty === option.value ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'"
            :aria-pressed="model.difficulty === option.value"
            :disabled="readonly"
            @click="model.difficulty = option.value"
          >
            <span aria-hidden="true">{{ option.emoji }}</span> {{ option.label }}
          </button>
        </div>
      </fieldset>
    </div>
  </div>
</template>
