<script setup lang="ts">
import { isCompleteTotpCode, type MfaDevice } from '~/utils/mfa'

interface Props {
  cancelLabel?: string
}

withDefaults(defineProps<Props>(), {
  cancelLabel: 'Usar otra cuenta',
})

const emit = defineEmits<{
  verified: []
  cancel: []
}>()

const { getDevices, verifyCode, cancelChallenge } = useMfa()

const devices = ref<MfaDevice[]>([])
const deviceId = ref('')
const code = ref('')
const errorMessage = ref<string | null>(null)
const isLoading = ref(true)
const isVerifying = ref(false)

const deviceOptions = computed(() => devices.value.map(device => ({ value: device.id, label: device.name })))

const loadDevices = async (): Promise<void> => {
  isLoading.value = true
  errorMessage.value = null
  const list = await getDevices()
  devices.value = list ?? []
  deviceId.value = devices.value[0]?.id ?? ''
  if (!deviceId.value) errorMessage.value = 'No pudimos cargar tus dispositivos. Revisa tu conexión e intenta de nuevo.'
  isLoading.value = false
}

onMounted(loadDevices)

const handleSubmit = async (): Promise<void> => {
  if (isVerifying.value || !deviceId.value) return
  if (!isCompleteTotpCode(code.value)) {
    errorMessage.value = 'Escribe los 6 dígitos que muestra tu app.'
    return
  }
  isVerifying.value = true
  errorMessage.value = null
  const { success, error } = await verifyCode(deviceId.value, code.value)
  isVerifying.value = false
  if (success) {
    emit('verified')
    return
  }
  code.value = ''
  errorMessage.value = error
}

const handleCancel = async (): Promise<void> => {
  await cancelChallenge()
  emit('cancel')
}
</script>

<template>
  <div>
    <div class="text-center mb-8">
      <div class="inline-flex items-center justify-center w-16 h-16 bg-indigo-100 rounded-2xl mb-5">
        <svg class="w-8 h-8 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
        </svg>
      </div>
      <h2 class="text-2xl font-bold text-slate-900">Verificación en dos pasos</h2>
      <p class="text-slate-500 mt-3 text-base">Escribe el código de 6 dígitos que muestra tu app de autenticación.</p>
    </div>

    <p
      v-if="errorMessage"
      role="alert"
      class="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ errorMessage }}
    </p>

    <BtnApp v-if="!isLoading && !devices.length" type="button" variant="secondary" size="lg" block @click="loadDevices">
      Intentar de nuevo
    </BtnApp>

    <form v-else class="space-y-6" @submit.prevent="handleSubmit">
      <FormSelect v-if="devices.length > 1" id="mfa-device" v-model="deviceId" label="Dispositivo" :options="deviceOptions" />
      <FormInput
        id="mfa-code"
        v-model="code"
        label="Código"
        placeholder="123456"
        autocomplete="one-time-code"
        inputmode="numeric"
        required
      />
      <BtnApp type="submit" variant="primary" size="lg" :disabled="isLoading" :loading="isVerifying" loading-text="Verificando..." block>
        Verificar
      </BtnApp>
    </form>

    <div class="mt-8 text-center space-y-3">
      <button type="button" class="text-base text-indigo-600 hover:text-indigo-700 font-medium transition-colors" @click="handleCancel">
        {{ cancelLabel }}
      </button>
      <p class="text-sm text-slate-500">¿Perdiste tu dispositivo? Usa otro que hayas registrado o contacta a quien administra Flowbit.</p>
    </div>
  </div>
</template>
