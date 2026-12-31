<script lang="ts">
import type { ServiceContractInsert, ServiceContractRow } from '~/types/service.types'

export interface ServiceContractFormData {
  /** Vacío al crear = folio consecutivo de la empresa. */
  contract_number: string
  name: string
  partner_id: string
  service_type_id: string
  salesperson_partner_id: string
  start_date: string
  end_date: string
  /** `periodo:intervalo`. */
  billing: string
  payment_term_days: number
  expiry_notice_days: number
  currency: string
  description: string
  terms: string
  internal_notes: string
}

export const createEmptyServiceContractForm = (currency = 'MXN', startDate = ''): ServiceContractFormData => ({
  contract_number: '',
  name: '',
  partner_id: '',
  service_type_id: '',
  salesperson_partner_id: '',
  start_date: startDate,
  end_date: '',
  billing: 'monthly:1',
  payment_term_days: 0,
  expiry_notice_days: 30,
  currency,
  description: '',
  terms: '',
  internal_notes: ''
})

export const mapServiceContractToForm = (row: ServiceContractRow): ServiceContractFormData => ({
  contract_number: row.contract_number,
  name: row.name,
  partner_id: row.partner_id,
  service_type_id: row.service_type_id ?? '',
  salesperson_partner_id: row.salesperson_partner_id ?? '',
  start_date: row.start_date,
  end_date: row.end_date,
  billing: serviceBillingKey(row.billing_period, row.billing_interval),
  payment_term_days: row.payment_term_days,
  expiry_notice_days: row.expiry_notice_days,
  currency: row.currency,
  description: row.description ?? '',
  terms: row.terms ?? '',
  internal_notes: row.internal_notes ?? ''
})

export const mapFormToServiceContract = (form: ServiceContractFormData): Omit<ServiceContractInsert, 'company_id'> => {
  const { period, interval } = parseServiceBillingKey(form.billing)
  return {
    contract_number: form.contract_number.trim(),
    name: form.name.trim(),
    partner_id: form.partner_id,
    service_type_id: form.service_type_id || null,
    // Vacío al crear: la base deja a quien lo crea.
    salesperson_partner_id: form.salesperson_partner_id || null,
    start_date: form.start_date,
    end_date: form.end_date,
    billing_period: period,
    billing_interval: interval,
    payment_term_days: Math.max(0, Math.round(Number(form.payment_term_days) || 0)),
    expiry_notice_days: Math.max(0, Math.round(Number(form.expiry_notice_days) || 0)),
    currency: form.currency || 'MXN',
    description: form.description.trim() || null,
    terms: form.terms.trim() || null,
    internal_notes: form.internal_notes.trim() || null
  }
}

/** Mensaje de error, o `null` si se puede guardar. */
export const validateServiceContractForm = (form: ServiceContractFormData): string | null => {
  if (!form.name.trim()) return 'El nombre del servicio es obligatorio.'
  if (!form.partner_id) return 'Elige el cliente del servicio.'
  if (!form.start_date || !form.end_date) return 'Indica la fecha de inicio y la de fin del contrato.'
  if (form.end_date < form.start_date) return 'El contrato termina antes de empezar.'
  if (Number(form.payment_term_days) < 0 || Number(form.payment_term_days) > 365) return 'Los días para pagar van de 0 a 365.'
  return null
}
</script>

<script setup lang="ts">
type SelectOption = { value: string; label: string }

interface Props {
  readonly?: boolean
  /** Servicio que ya no está en borrador: cliente, vigencia, periodicidad y moneda no se editan. */
  lockTerms?: boolean
  partnerOptions?: SelectOption[]
  typeOptions?: SelectOption[]
  salespersonOptions?: SelectOption[]
  /** Solo owner/admin asigna el servicio a otra persona. */
  canAssignSalesperson?: boolean
  /** Nombre del vendedor cuando no se ofrece el selector. */
  salespersonName?: string
}

const props = withDefaults(defineProps<Props>(), {
  readonly: false,
  lockTerms: false,
  partnerOptions: () => [],
  typeOptions: () => [],
  salespersonOptions: () => [],
  canAssignSalesperson: false,
  salespersonName: ''
})

const formData = defineModel<ServiceContractFormData>({ required: true })

const billingOptions = SERVICE_BILLING_OPTIONS.map(o => ({ value: o.value, label: o.label }))

const currencyOptions = [
  { value: 'MXN', label: 'MXN — Peso mexicano' },
  { value: 'USD', label: 'USD — Dólar estadounidense' },
  { value: 'EUR', label: 'EUR — Euro' }
]

const termsLocked = computed(() => props.readonly || props.lockTerms)

const billing = computed(() => parseServiceBillingKey(formData.value.billing))

/** Cuántos cargos generará el contrato y si el último periodo queda a medias. */
const periodSummary = computed(() => {
  const { start_date: start, end_date: end } = formData.value
  if (!start || !end || end < start) return null
  const { period, interval } = billing.value
  const count = countServicePeriods(start, end, period, interval)
  return {
    count,
    partial: !serviceEndsOnPeriodBoundary(start, end, period, interval),
    lastStart: servicePeriodStart(start, period, interval, Math.max(0, count - 1)),
    lastEnd: servicePeriodEnd(start, period, interval, Math.max(0, count - 1))
  }
})
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <FormInput
        id="service-name"
        v-model="formData.name"
        label="Nombre del servicio"
        placeholder="Ej: Internet oficina matriz"
        :readonly="readonly"
        required
        size="md"
      />
      <FormInput
        id="service-contract-number"
        v-model="formData.contract_number"
        label="Número de contrato"
        placeholder="Se asigna al guardar (CT-000001)"
        :readonly="readonly"
        :maxlength="60"
        size="md"
        hint="Déjalo vacío para usar el folio consecutivo, o escribe el del contrato firmado."
      />
      <FormSelect
        id="service-partner"
        v-model="formData.partner_id"
        label="Cliente"
        placeholder="Selecciona el cliente"
        :options="partnerOptions"
        :disabled="termsLocked"
        required
        size="md"
      />
      <FormSelect
        id="service-type"
        v-model="formData.service_type_id"
        label="Tipo de servicio"
        placeholder="Sin tipo"
        :options="typeOptions"
        :disabled="readonly"
        clearable
        size="md"
      />
      <FormSelect
        v-if="canAssignSalesperson && salespersonOptions.length > 0"
        id="service-salesperson"
        v-model="formData.salesperson_partner_id"
        label="Vendedor"
        placeholder="Selecciona…"
        :options="salespersonOptions"
        :disabled="readonly"
        size="md"
      />
      <FormInput
        v-else
        id="service-salesperson"
        :model-value="salespersonName || 'Quien crea el servicio'"
        label="Vendedor"
        readonly
        size="md"
      />
      <FormSelect
        id="service-currency"
        v-model="formData.currency"
        label="Moneda"
        :options="currencyOptions"
        :disabled="termsLocked"
        :searchable="false"
        size="md"
      />
    </div>

    <h4 class="text-base font-medium text-slate-700 border-b border-slate-100 pb-2">
      Vigencia y cobro
    </h4>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      <FormInput
        id="service-start-date"
        v-model="formData.start_date"
        type="date"
        label="Inicio del contrato"
        :readonly="termsLocked"
        required
        size="md"
      />
      <FormInput
        id="service-end-date"
        v-model="formData.end_date"
        type="date"
        label="Fin del contrato"
        :readonly="termsLocked"
        :min="formData.start_date || undefined"
        required
        size="md"
      />
      <FormSelect
        id="service-billing"
        v-model="formData.billing"
        label="Se cobra"
        :options="billingOptions"
        :disabled="termsLocked"
        :searchable="false"
        size="md"
      />
      <FormInput
        id="service-payment-term"
        v-model="formData.payment_term_days"
        type="number"
        label="Días para pagar"
        :readonly="readonly"
        :min="0"
        :max="365"
        size="md"
      />
    </div>

    <p v-if="lockTerms && !readonly" class="text-sm text-slate-500">
      Cliente, vigencia, periodicidad y moneda se fijan al activar el servicio. La vigencia se extiende con «Renovar».
    </p>

    <div
      v-if="periodSummary && !lockTerms"
      class="rounded-xl border px-4 py-3 text-sm"
      :class="periodSummary.partial ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'"
      role="status"
    >
      <p>
        El contrato genera {{ periodSummary.count }} {{ periodSummary.count === 1 ? 'cargo' : 'cargos' }},
        cada uno el primer día de su periodo.
      </p>
      <p v-if="periodSummary.partial" class="mt-1">
        El último periodo ({{ formatCalendarDate(periodSummary.lastStart) }} – {{ formatCalendarDate(periodSummary.lastEnd) }})
        termina después del fin del contrato y se cobra completo. Si no lo quieres así, ajusta la fecha de fin.
      </p>
    </div>

    <h4 class="text-base font-medium text-slate-700 border-b border-slate-100 pb-2">
      Descripción
    </h4>
    <FormTextArea
      id="service-description"
      v-model="formData.description"
      label="Descripción del servicio"
      placeholder="Qué incluye el servicio para el cliente"
      :readonly="readonly"
      :rows="3"
    />
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <FormTextArea
        id="service-terms"
        v-model="formData.terms"
        label="Condiciones del contrato"
        placeholder="Plazos, penalizaciones, niveles de servicio…"
        :readonly="readonly"
        :rows="3"
      />
      <FormTextArea
        id="service-internal-notes"
        v-model="formData.internal_notes"
        label="Notas internas"
        placeholder="Solo las ve tu equipo"
        :readonly="readonly"
        :rows="3"
      />
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      <FormInput
        id="service-expiry-notice"
        v-model="formData.expiry_notice_days"
        type="number"
        label="Avisar del vencimiento (días antes)"
        :readonly="readonly"
        :min="0"
        :max="365"
        size="md"
      />
    </div>
  </div>
</template>
