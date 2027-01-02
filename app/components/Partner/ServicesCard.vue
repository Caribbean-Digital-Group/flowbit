<script setup lang="ts">
import type { ServiceContractView } from '~/composables/useServiceContract'

/** Tarjeta «Servicios» del contacto (TRY-171): sus contratos y el alta de uno nuevo a su nombre. */
interface Props {
  companyId: string | null
  partnerId: string
}

const props = defineProps<Props>()

const { getByPartner } = useServiceContract()

const contracts = shallowRef<ServiceContractView[]>([])

const load = async () => {
  contracts.value = props.companyId && props.partnerId
    ? await getByPartner(props.companyId, props.partnerId)
    : []
}

watch(() => [props.companyId, props.partnerId], () => { void load() }, { immediate: true })

const summary = computed(() => {
  const active = contracts.value.filter(c => c.status === 'active').length
  return active === 1 ? '1 activo' : `${active} activos`
})
</script>

<template>
  <!-- Sin contratos no se muestra: la mayoría de los contactos no tienen servicios. -->
  <section
    v-if="contracts.length"
    class="mt-6 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-lg shadow-slate-200/50"
    aria-labelledby="partner-services-title"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 id="partner-services-title" class="text-sm font-semibold text-slate-800">Servicios</h3>
        <p class="text-xs text-slate-500">Contratos con cobro recurrente de este cliente · {{ summary }}</p>
      </div>
      <NuxtLink
        :to="{ path: '/admin/services/create', query: { partner: partnerId } }"
        class="rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        Nuevo servicio
      </NuxtLink>
    </div>
    <ServiceContractRelatedList class="mt-2" :contracts="contracts" />
  </section>
</template>
