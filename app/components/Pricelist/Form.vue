<script lang="ts">
import type { Tables, TablesInsert } from '~/types/database.types'

export interface PricelistFormData {
  name: string
  code: string
  currency: string
  start_date: string
  end_date: string
  is_default: boolean
}

export const createEmptyPricelistForm = (currency = 'MXN'): PricelistFormData => ({
  name: '',
  code: '',
  currency,
  start_date: '',
  end_date: '',
  is_default: false
})

export const mapPricelistToForm = (row: Tables<'product_pricelist'>): PricelistFormData => ({
  name: row.name,
  code: row.code ?? '',
  currency: row.currency ?? 'MXN',
  start_date: row.start_date ?? '',
  end_date: row.end_date ?? '',
  is_default: row.is_default ?? false
})

export const mapFormToPricelist = (form: PricelistFormData): Omit<TablesInsert<'product_pricelist'>, 'company_id'> => ({
  name: form.name.trim(),
  code: form.code.trim() || null,
  currency: form.currency || 'MXN',
  start_date: form.start_date || null,
  end_date: form.end_date || null,
  is_default: form.is_default
})

/** Mensaje de error del encabezado, o `null` si se puede guardar. */
export const validatePricelistForm = (form: PricelistFormData): string | null => {
  if (!form.name.trim()) return 'El nombre es obligatorio.'
  if (form.start_date && form.end_date && form.end_date < form.start_date) {
    return 'La vigencia termina antes de empezar.'
  }
  return null
}
</script>

<script setup lang="ts">
interface Props {
  readonly?: boolean
}

withDefaults(defineProps<Props>(), { readonly: false })

const formData = defineModel<PricelistFormData>({ required: true })

const currencyOptions = [
  { value: 'MXN', label: 'MXN — Peso mexicano' },
  { value: 'USD', label: 'USD — Dólar estadounidense' },
  { value: 'EUR', label: 'EUR — Euro' }
]
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <FormInput
        v-model="formData.name"
        label="Nombre"
        placeholder="Ej: Mayoreo, Distribuidores, Clientes VIP"
        :readonly="readonly"
        required
        size="md"
      />
      <FormInput
        v-model="formData.code"
        label="Código (opcional)"
        placeholder="Ej: MAY"
        :readonly="readonly"
        :maxlength="50"
        size="md"
      />
      <FormSelect
        v-model="formData.currency"
        label="Moneda"
        :options="currencyOptions"
        :disabled="readonly"
        size="md"
      />
      <div class="grid grid-cols-2 gap-4">
        <FormInput
          v-model="formData.start_date"
          type="date"
          label="Vigente desde"
          :readonly="readonly"
          size="md"
        />
        <FormInput
          v-model="formData.end_date"
          type="date"
          label="Vigente hasta"
          :readonly="readonly"
          size="md"
        />
      </div>
    </div>

    <label class="flex items-start gap-3 p-3 bg-slate-50 rounded-lg cursor-pointer">
      <input
        v-model="formData.is_default"
        type="checkbox"
        :disabled="readonly"
        class="mt-0.5 w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
      />
      <span class="text-sm text-slate-700 select-none">
        <span class="font-medium">Lista predeterminada</span>
        <span class="block text-slate-500">
          Se aplica a los clientes sin lista asignada. Solo puede haber una por empresa.
        </span>
      </span>
    </label>
  </div>
</template>
