<script lang="ts">
export type { ValleTaskFormData } from '~/utils/valle/missions'
export { createEmptyValleTaskForm } from '~/utils/valle/missions'
</script>

<script setup lang="ts">
import type { ValleTaskFormData } from '~/utils/valle/missions'
import { createEmptyValleTaskForm } from '~/utils/valle/missions'

/** Alta rápida de una tarea de proyecto desde el Taller. Lo demás se edita en el panel. */
interface Option {
  value: string
  label: string
}

interface Props {
  projects: Option[]
  assignees: Option[]
  readonly?: boolean
}

withDefaults(defineProps<Props>(), { readonly: false })

const model = defineModel<ValleTaskFormData>({ default: () => createEmptyValleTaskForm() })

const PRIORITIES: Option[] = [
  { value: 'low', label: 'Baja' },
  { value: 'medium', label: 'Media' },
  { value: 'high', label: 'Alta' },
  { value: 'urgent', label: 'Urgente' }
]

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50 disabled:text-slate-500'
</script>

<template>
  <div class="space-y-4">
    <p v-if="!projects.length" class="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
      Una tarea pertenece a un proyecto y aún no hay proyectos activos. Crea uno en Proyectos, o usa una misión del Tablón.
    </p>

    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Proyecto</span>
      <select v-model="model.projectId" :class="inputClass" :disabled="readonly || !projects.length" required>
        <option value="" disabled>Elige un proyecto</option>
        <option v-for="option in projects" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </label>

    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Tarea</span>
      <input
        v-model="model.name"
        type="text"
        :class="inputClass"
        maxlength="200"
        :disabled="readonly"
        placeholder="Ej. Enviar la propuesta al cliente"
        required
      >
    </label>

    <label class="block">
      <span class="mb-1 block text-sm font-semibold text-slate-800">Responsable</span>
      <select v-model="model.responsiblePartnerId" :class="inputClass" :disabled="readonly">
        <option value="">Sin responsable</option>
        <option v-for="option in assignees" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </label>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label class="block">
        <span class="mb-1 block text-sm font-semibold text-slate-800">Fecha límite <span class="font-normal text-slate-400">(opcional)</span></span>
        <input v-model="model.dueDate" type="date" :class="inputClass" :disabled="readonly">
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-semibold text-slate-800">Prioridad</span>
        <select v-model="model.priority" :class="inputClass" :disabled="readonly">
          <option v-for="option in PRIORITIES" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
    </div>
  </div>
</template>
