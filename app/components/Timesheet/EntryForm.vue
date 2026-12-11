<script lang="ts">
import { localDateKey } from '~/utils/dates'

export interface TimesheetEntryFormData {
  task_id: string
  work_date: string
  /** Texto tal como lo escribe el usuario: «1.5», «1,5» o «1:30». Se lee con `parseHoursInput`. */
  hours: string
  description: string
  billable: boolean
}

export const createEmptyTimesheetEntryForm = (
  taskId = '',
  workDate: string = localDateKey()
): TimesheetEntryFormData => ({
  task_id: taskId,
  work_date: workDate,
  hours: '',
  description: '',
  billable: true
})
</script>

<script setup lang="ts">
interface Props {
  readonly?: boolean
  /** Si trae opciones, muestra el selector de tarea (vista «Mis horas»). */
  taskOptions?: { value: string; label: string }[]
  submitting?: boolean
  submitLabel?: string
  /** Muestra «Cancelar» (por ejemplo, al editar un registro). */
  cancellable?: boolean
  error?: string | null
}

withDefaults(defineProps<Props>(), {
  readonly: false,
  taskOptions: () => [],
  submitting: false,
  submitLabel: 'Registrar horas',
  cancellable: false,
  error: null
})

const emit = defineEmits<{
  submit: []
  cancel: []
}>()

const formData = defineModel<TimesheetEntryFormData>({ required: true })
</script>

<template>
  <form class="space-y-4" @submit.prevent="emit('submit')">
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2" :class="taskOptions.length > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'">
      <div v-if="taskOptions.length > 0" class="sm:col-span-2">
        <FormSelect
          v-model="formData.task_id"
          :options="taskOptions"
          label="Tarea"
          placeholder="Elige una tarea"
          :searchable="true"
          search-placeholder="Buscar tarea o proyecto…"
          :disabled="readonly"
          required
        />
      </div>
      <FormInput
        v-model="formData.work_date"
        type="date"
        label="Fecha"
        :readonly="readonly"
        required
      />
      <FormInput
        v-model="formData.hours"
        type="text"
        label="Horas"
        placeholder="1.5 o 1:30"
        hint="Máximo 24 por registro"
        :readonly="readonly"
        required
      />
      <div :class="taskOptions.length > 0 ? 'sm:col-span-2 lg:col-span-3' : 'sm:col-span-2'">
        <FormInput
          v-model="formData.description"
          type="text"
          label="Descripción"
          placeholder="¿Qué hiciste?"
          :maxlength="500"
          :readonly="readonly"
        />
      </div>
      <label class="flex items-center gap-2 cursor-pointer self-center pt-5">
        <input
          v-model="formData.billable"
          type="checkbox"
          :disabled="readonly"
          class="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
        >
        <span class="text-sm text-slate-700">Facturable</span>
      </label>
    </div>

    <p v-if="error" class="rounded-xl border border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">
      {{ error }}
    </p>

    <div v-if="!readonly" class="flex flex-wrap justify-end gap-2">
      <BtnApp
        v-if="cancellable"
        variant="ghost"
        size="sm"
        label="Cancelar"
        @click="emit('cancel')"
      />
      <BtnApp
        type="submit"
        size="sm"
        :label="submitLabel"
        :loading="submitting"
        loading-text="Guardando…"
      />
    </div>
  </form>
</template>
