<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Tables } from '~/types/database.types'
import { DUPLICATE_REASON_LABELS, findDuplicateGroups } from '~/utils/partnerDuplicates'

definePageMeta({
  layout: 'admin'
})

type Partner = Tables<'partner'>

const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(useAuthStore())
const { getPartnersByCompany } = usePartner()

const partners = shallowRef<Partner[]>([])
const isLoading = ref(true)
const notice = ref<string | null>(null)
/** Contacto que se conserva en cada grupo; sin elección, el sugerido. */
const keeperByGroup = ref<Record<string, string>>({})
const pending = ref<{ source: Partner, target: Partner } | null>(null)
const isModalOpen = ref(false)
let loadSeq = 0

const groups = computed(() => findDuplicateGroups(partners.value).map((group) => {
  const keeper = group.partners.find(p => p.id === keeperByGroup.value[group.key]) ?? group.partners[0]!
  return { ...group, keeper }
}))

const contactName = (partner: Partner): string => partner.display_name?.trim() || partner.name

const contactDetail = (partner: Partner): string =>
  [partner.email, partner.vat, partner.phone || partner.mobile].filter(Boolean).join(' · ') || 'Sin datos de contacto'

const load = async () => {
  const seq = ++loadSeq
  const companyId = selectedCompanyId.value
  if (!companyId || !isSelectedCompanyAdmin.value) {
    partners.value = []
    isLoading.value = false
    return
  }
  isLoading.value = true
  const list = await getPartnersByCompany(companyId, { active: true })
  if (seq !== loadSeq) return
  partners.value = list
  isLoading.value = false
}

watch([selectedCompanyId, isSelectedCompanyAdmin], () => {
  notice.value = null
  isModalOpen.value = false
  void load()
}, { immediate: true })

const reviewMerge = (source: Partner, target: Partner) => {
  notice.value = null
  pending.value = { source, target }
  isModalOpen.value = true
}

const handleMerged = async () => {
  if (pending.value) {
    notice.value = `«${contactName(pending.value.source)}» se fusionó en «${contactName(pending.value.target)}».`
  }
  await load()
}
</script>

<template>
  <div class="w-full space-y-6 py-4">
    <header class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">Contactos duplicados</h1>
        <p class="mt-1 text-sm text-slate-500">
          Contactos con el mismo correo, RFC, teléfono o nombre. Elige cuál conservar y fusiona los demás en él.
        </p>
      </div>
      <BtnApp variant="secondary" size="sm" @click="navigateTo('/admin/partners')">Volver a Contactos</BtnApp>
    </header>

    <p
      v-if="notice"
      class="rounded-2xl border border-emerald-100 bg-emerald-50 px-6 py-4 text-sm text-emerald-800"
      role="status"
    >
      {{ notice }}
    </p>

    <p
      v-if="!isSelectedCompanyAdmin"
      class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-900"
    >
      Solo un owner o admin de la empresa puede fusionar contactos.
    </p>

    <p
      v-else-if="isLoading"
      class="rounded-2xl bg-white px-6 py-16 text-center text-slate-500 shadow-lg shadow-slate-200/50"
      role="status"
    >
      Buscando duplicados…
    </p>

    <p
      v-else-if="groups.length === 0"
      class="rounded-2xl bg-white px-6 py-16 text-center text-slate-500 shadow-lg shadow-slate-200/50"
    >
      No hay contactos que parezcan repetidos.
    </p>

    <template v-else>
      <section
        v-for="group in groups"
        :key="group.key"
        class="rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50"
        :aria-label="`Posibles duplicados de ${contactName(group.keeper)}`"
      >
        <div class="mb-4 flex flex-wrap gap-2">
          <BadgeApp v-for="reason in group.reasons" :key="reason" :label="DUPLICATE_REASON_LABELS[reason]" variant="primary" />
        </div>
        <ul class="divide-y divide-slate-100">
          <li v-for="partner in group.partners" :key="partner.id" class="flex flex-wrap items-center gap-4 py-3">
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input
                type="radio"
                class="h-4 w-4 border-slate-300 text-indigo-600"
                :name="`keep-${group.key}`"
                :checked="partner.id === group.keeper.id"
                @change="keeperByGroup[group.key] = partner.id"
              >
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-slate-800">{{ contactName(partner) }}</span>
                <span class="block truncate text-xs text-slate-500">{{ contactDetail(partner) }}</span>
              </span>
            </label>
            <NuxtLink :to="`/admin/partners/${partner.id}`" class="text-sm text-indigo-600 hover:underline">
              Ver ficha
            </NuxtLink>
            <span v-if="partner.id === group.keeper.id" class="text-sm font-medium text-emerald-700">Se conserva</span>
            <BtnApp v-else variant="secondary" size="sm" @click="reviewMerge(partner, group.keeper)">
              Revisar fusión
            </BtnApp>
          </li>
        </ul>
      </section>
    </template>

    <PartnerMergeModal
      v-if="pending && selectedCompanyId"
      v-model="isModalOpen"
      :company-id="selectedCompanyId"
      :source="pending.source"
      :target="pending.target"
      @merged="handleMerged"
    />
  </div>
</template>
