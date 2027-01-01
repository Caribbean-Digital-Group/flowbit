<script setup lang="ts">
import type { ServiceContractView } from '~/composables/useServiceContract'

/** Servicios de un lead o de un contacto (TRY-171), con enlace a la ficha de cada uno. */
interface Props {
  contracts: ServiceContractView[]
}

defineProps<Props>()
</script>

<template>
  <ul class="space-y-2">
    <li v-for="contract in contracts" :key="contract.id">
      <NuxtLink
        :to="`/admin/services/${contract.id}`"
        class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-200"
      >
        <span class="min-w-0">
          <span class="block truncate text-sm font-semibold text-slate-800">{{ contract.name }}</span>
          <span class="block text-xs text-slate-500">
            {{ contract.contract_number }} · {{ serviceBillingLabel(contract.billing_period, contract.billing_interval) }}
            · {{ formatCalendarDate(contract.start_date) }} – {{ formatCalendarDate(contract.end_date) }}
          </span>
        </span>
        <BadgeApp
          :label="SERVICE_CONTRACT_STATUS_LABELS[contract.status]"
          :variant="SERVICE_CONTRACT_STATUS_VARIANTS[contract.status]"
        />
      </NuxtLink>
    </li>
  </ul>
</template>
