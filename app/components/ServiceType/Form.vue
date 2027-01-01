<script lang="ts">
import type { ServiceTypeInsert, ServiceTypeRow } from '~/types/service.types'

export interface ServiceTypeFormData {
  name: string
  description: string
  /** `periodo:intervalo`, como en el formulario del servicio. */
  billing: string
  default_rate_product_id: string
}

export const createEmptyServiceTypeForm = (): ServiceTypeFormData => ({
  name: '',
  description: '',
  billing: 'monthly:1',
  default_rate_product_id: ''
})

export const mapServiceTypeToForm = (row: ServiceTypeRow): ServiceTypeFormData => ({
  name: row.name,
  description: row.description ?? '',
  billing: serviceBillingKey(row.default_billing_period, row.default_billing_interval),
  default_rate_product_id: row.default_rate_product_id ?? ''
})

export const mapFormToServiceType = (form: ServiceTypeFormData): Omit<ServiceTypeInsert, 'company_id'> => {
  const { period, interval } = parseServiceBillingKey(form.billing)
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    default_billing_period: period,
    default_billing_interval: interval,
    default_rate_product_id: form.default_rate_product_id || null
  }
}

/** Mensaje de error, o `null` si se puede guardar. */
export const validateServiceTypeForm = (form: ServiceTypeFormData): string | null =>
  form.name.trim() ? null : 'El nombre es obligatorio.'
</script>

<script setup lang="ts">
interface Props {
  readonly?: boolean
  /** Productos marcados como tarifa de servicio. */
  rateOptions?: { value: string; label: string }[]
}

withDefaults(defineProps<Props>(), { readonly: false, rateOptions: () => [] })

const formData = defineModel<ServiceTypeFormData>({ required: true })

const billingOptions = SERVICE_BILLING_OPTIONS.map(o => ({ value: o.value, label: o.label }))
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <FormInput
        id="service-type-name"
        v-model="formData.name"
        label="Nombre"
        placeholder="Ej: Internet, Soporte técnico, Renta de equipo"
        :readonly="readonly"
        required
        size="md"
      />
      <FormSelect
        id="service-type-billing"
        v-model="formData.billing"
        label="Periodicidad sugerida"
        :options="billingOptions"
        :disabled="readonly"
        :searchable="false"
        size="md"
      />
      <FormSelect
        id="service-type-rate"
        v-model="formData.default_rate_product_id"
        label="Tarifa sugerida (opcional)"
        placeholder="Sin tarifa sugerida"
        :options="rateOptions"
        :disabled="readonly"
        clearable
        size="md"
        hint="Solo aparecen los productos marcados como tarifa de servicio."
      />
    </div>
    <FormTextArea
      id="service-type-description"
      v-model="formData.description"
      label="Descripción"
      placeholder="Qué incluye este tipo de servicio"
      :readonly="readonly"
      :rows="3"
    />
    <p class="text-sm text-slate-500">
      La periodicidad y la tarifa se proponen al elegir este tipo en un servicio nuevo; ahí se pueden cambiar.
    </p>
  </div>
</template>
