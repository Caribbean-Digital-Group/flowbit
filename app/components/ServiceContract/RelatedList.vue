<script setup lang="ts">
import type { ServiceContractView } from '~/composables/useServiceContract'

/** Servicios ligados a un lead o a un contacto (TRY-171): contrato, estado, periodicidad y vigencia. */
interface Props {
  contracts: ServiceContractView[]
  /** En la ficha del contacto el cliente sobra. */
  showPartner?: boolean
}

withDefaults(defineProps<Props>(), { showPartner: false })

const partnerName = (contract: ServiceContractView): string =>
  (contract.partner?.display_name?.trim() || contract.partner?.name)?.trim() || '—'
</script>

<template>
  <ul class="divide-y divide-slate-100">
    <li
      v-for="contract in contracts"
      :key="contract.id"
      class="flex flex-wrap items-center justify-between gap-3 py-3"
    >
      <div class="min-w-0">
        <NuxtLink
          :to="`/admin/services/${contract.id}`"
          class="text-sm font-semibold text-indigo-700 hover:underline"
        >
          {{ contract.contract_number }} · {{ contract.name }}
        </NuxtLink>
        <p class="mt-0.5 text-xs text-slate-500">
          <template v-if="showPartner">{{ partnerName(contract) }} · </template>
          {{ serviceBillingLabel(contract.billing_period, contract.billing_interval) }}
          · del {{ formatCalendarDate(contract.start_date) }} al {{ formatCalendarDate(contract.end_date) }}
          <template v-if="contract.status === 'active' && contract.next_charge_date">
            · próximo cargo {{ formatCalendarDate(contract.next_charge_date) }}
          </template>
        </p>
      </div>
      <BadgeApp
        :variant="SERVICE_CONTRACT_STATUS_VARIANTS[contract.status]"
        :label="SERVICE_CONTRACT_STATUS_LABELS[contract.status]"
      />
    </li>
  </ul>
</template>
