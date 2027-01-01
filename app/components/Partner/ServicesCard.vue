<script setup lang="ts">
import type { ServiceContractView } from '~/composables/useServiceContract'

/** Tarjeta «Servicios» del contacto (TRY-171). No aparece si el contacto no tiene contratos. */
interface Props {
  companyId: string | null
  partnerId: string
}

const props = defineProps<Props>()

const { getRelated } = useServiceContract()
const contracts = shallowRef<ServiceContractView[]>([])

watch(() => [props.companyId, props.partnerId] as const, async ([companyId, partnerId]) => {
  contracts.value = []
  if (!companyId) return
  const found = await getRelated(companyId, { partnerId })
  // Si mientras tanto cambió la empresa o el contacto, la respuesta ya no aplica.
  if (companyId === props.companyId && partnerId === props.partnerId) contracts.value = found
}, { immediate: true })
</script>

<template>
  <section
    v-if="contracts.length"
    class="mt-6 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-lg shadow-slate-200/50"
    aria-labelledby="partner-services-title"
  >
    <h3 id="partner-services-title" class="mb-3 text-base font-semibold text-slate-800">Servicios</h3>
    <ServiceContractRelatedList :contracts="contracts" />
  </section>
</template>
