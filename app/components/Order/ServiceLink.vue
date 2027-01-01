<script setup lang="ts">
/**
 * Servicio al que pertenece una orden de venta (TRY-170).
 *
 * - Una orden generada por un cargo recurrente muestra su servicio y no se desliga.
 * - Una orden normal se puede ligar a un servicio vigente del mismo cliente (instalación, un extra)
 *   y desligar después. Si el cliente no tiene servicios, la tarjeta no aparece.
 * La base vuelve a validar que orden y servicio sean de la misma empresa.
 */
import type { ServiceContractOption } from '~/composables/useServiceContract'

interface Props {
  orderId: string
  companyId: string
  /** Cliente de la orden: solo se ofrecen sus servicios. */
  partnerId?: string | null
  readonly?: boolean
}

const props = withDefaults(defineProps<Props>(), { partnerId: null, readonly: false })

const { getOrderLink, getLinkableByPartner, setOrderLink } = useServiceContract()

const contract = ref<ServiceContractOption | null>(null)
const isCharge = ref(false)
const options = ref<ServiceContractOption[]>([])
const selectedId = ref('')
const isLoaded = ref(false)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const selectOptions = computed(() => options.value.map(option => ({
  value: option.id,
  label: `${option.contract_number} · ${option.name}`
})))

const canLink = computed(() => !props.readonly && !contract.value && options.value.length > 0)
const canUnlink = computed(() => !props.readonly && !!contract.value && !isCharge.value)
const isVisible = computed(() => isLoaded.value && (!!contract.value || canLink.value))

const load = async () => {
  if (!props.orderId || !props.companyId) return
  const link = await getOrderLink(props.orderId, props.companyId)
  contract.value = link?.contract ?? null
  isCharge.value = link?.isCharge ?? false
  options.value = !contract.value && props.partnerId && !props.readonly
    ? await getLinkableByPartner(props.companyId, props.partnerId)
    : []
  selectedId.value = ''
  isLoaded.value = true
}

watch(() => [props.orderId, props.companyId, props.partnerId, props.readonly], () => { void load() }, { immediate: true })

const save = async (contractId: string | null) => {
  if (isSaving.value) return
  errorMessage.value = null
  isSaving.value = true
  try {
    const problem = await setOrderLink(props.orderId, props.companyId, contractId)
    if (problem) { errorMessage.value = problem; return }
    await load()
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <section
    v-if="isVisible"
    class="mt-8 rounded-2xl border border-slate-100 bg-slate-50/60 px-6 py-4"
    aria-labelledby="order-service-title"
  >
    <h4 id="order-service-title" class="text-sm font-semibold text-slate-700">Servicio</h4>

    <div v-if="contract" class="mt-2 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 text-sm">
        <NuxtLink
          :to="`/admin/services/${contract.id}`"
          class="font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
        >
          {{ contract.contract_number }} · {{ contract.name }}
        </NuxtLink>
        <BadgeApp
          class="ml-2"
          :label="SERVICE_CONTRACT_STATUS_LABELS[contract.status]"
          :variant="SERVICE_CONTRACT_STATUS_VARIANTS[contract.status]"
        />
        <p class="mt-1 text-slate-500">
          {{ isCharge ? 'Esta orden es un cargo recurrente del servicio.' : 'Orden ligada a mano a este servicio.' }}
        </p>
      </div>
      <BtnApp v-if="canUnlink" variant="ghost" size="sm" :disabled="isSaving" @click="save(null)">
        Desligar
      </BtnApp>
    </div>

    <div v-else class="mt-2 flex flex-wrap items-end gap-3">
      <FormSelect
        id="order-service-link"
        v-model="selectedId"
        class="w-full sm:w-80"
        label="Ligar a un servicio del cliente"
        placeholder="Selecciona el servicio"
        :options="selectOptions"
        size="sm"
      />
      <BtnApp variant="secondary" size="sm" :disabled="!selectedId || isSaving" @click="save(selectedId)">
        Ligar
      </BtnApp>
    </div>

    <p v-if="errorMessage" class="mt-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
  </section>
</template>
