<script setup lang="ts">
import QRCode from 'qrcode'
import { formatTotpSecret, isCompleteTotpCode, type MfaDevice } from '~/utils/mfa'
import type { MfaEnrollment } from '~/composables/useMfa'

const { getDevices, startEnrollment, verifyCode, removeDevice, deleteFactor } = useMfa()

const devices = ref<MfaDevice[]>([])
const isLoading = ref(true)
const loadFailed = ref(false)
const isBusy = ref(false)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

const isNaming = ref(false)
const deviceName = ref('')
const enrollment = ref<MfaEnrollment | null>(null)
const qrDataUrl = ref('')
const code = ref('')
const removingId = ref<string | null>(null)

const isActive = computed(() => devices.value.length > 0)

const loadDevices = async (): Promise<void> => {
  const list = await getDevices()
  loadFailed.value = list === null
  devices.value = list ?? []
  isLoading.value = false
}

onMounted(loadDevices)

const resetForm = (): void => {
  isNaming.value = false
  enrollment.value = null
  qrDataUrl.value = ''
  code.value = ''
  removingId.value = null
  errorMessage.value = null
}

const handleStart = (): void => {
  resetForm()
  successMessage.value = null
  deviceName.value = isActive.value ? 'Dispositivo de respaldo' : 'Mi teléfono'
  isNaming.value = true
}

const handleEnroll = async (): Promise<void> => {
  if (isBusy.value) return
  if (!deviceName.value.trim()) {
    errorMessage.value = 'Escribe un nombre para reconocer el dispositivo.'
    return
  }
  isBusy.value = true
  errorMessage.value = null
  const result = await startEnrollment(deviceName.value)
  if (result.enrollment) {
    qrDataUrl.value = await QRCode.toDataURL(result.enrollment.uri, { width: 192, margin: 1 })
    enrollment.value = result.enrollment
    isNaming.value = false
  } else {
    errorMessage.value = result.error
  }
  isBusy.value = false
}

const handleConfirm = async (): Promise<void> => {
  if (isBusy.value || !enrollment.value) return
  if (!isCompleteTotpCode(code.value)) {
    errorMessage.value = 'Escribe los 6 dígitos que muestra tu app.'
    return
  }
  isBusy.value = true
  errorMessage.value = null
  const { success, error } = await verifyCode(enrollment.value.factorId, code.value)
  if (success) {
    resetForm()
    await loadDevices()
    successMessage.value = 'Dispositivo agregado. Te pediremos el código la próxima vez que inicies sesión.'
  } else {
    code.value = ''
    errorMessage.value = error
  }
  isBusy.value = false
}

const handleCancelEnrollment = async (): Promise<void> => {
  const factorId = enrollment.value?.factorId
  resetForm()
  if (factorId) await deleteFactor(factorId)
}

const handleRemove = async (device: MfaDevice): Promise<void> => {
  if (isBusy.value) return
  isBusy.value = true
  errorMessage.value = null
  const { success, error } = await removeDevice(device.id)
  if (success) {
    resetForm()
    await loadDevices()
    successMessage.value = isActive.value
      ? `Se quitó «${device.name}».`
      : 'Verificación en dos pasos desactivada. Tu cuenta queda protegida solo con la contraseña.'
  } else {
    errorMessage.value = error
  }
  isBusy.value = false
}

const formatDate = (value: string): string =>
  new Date(value).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <section class="bg-white rounded-2xl shadow-lg shadow-slate-200/50 p-6 sm:p-8" aria-labelledby="two-step-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl">
        <div class="flex flex-wrap items-center gap-3">
          <h2 id="two-step-title" class="text-xl font-bold text-slate-800">Verificación en dos pasos</h2>
          <BadgeApp
            v-if="!isLoading && !loadFailed"
            :label="isActive ? 'Activa' : 'Inactiva'"
            :variant="isActive ? 'success' : 'warning'"
          />
        </div>
        <p class="mt-2 text-slate-500">
          Además de tu contraseña, te pedimos un código de tu teléfono al iniciar sesión.
          Aunque alguien consiga tu contraseña, no podrá entrar.
        </p>
      </div>
      <BtnApp
        v-if="!isLoading && !loadFailed && !isNaming && !enrollment"
        type="button"
        :variant="isActive ? 'secondary' : 'primary'"
        size="md"
        @click="handleStart"
      >
        {{ isActive ? 'Agregar otro dispositivo' : 'Activar' }}
      </BtnApp>
    </div>

    <p v-if="successMessage" role="status" class="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
      {{ successMessage }}
    </p>
    <p v-if="errorMessage" role="alert" class="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {{ errorMessage }}
    </p>
    <p v-if="loadFailed" role="alert" class="mt-5 text-sm text-slate-500">
      No pudimos cargar tus dispositivos. Actualiza la página para intentar de nuevo.
    </p>

    <!-- Dispositivos registrados -->
    <ul v-if="isActive" class="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200">
      <li v-for="device in devices" :key="device.id" class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <p class="font-medium text-slate-800">{{ device.name }}</p>
          <p class="text-sm text-slate-500">Agregado el {{ formatDate(device.createdAt) }}</p>
        </div>
        <div v-if="removingId === device.id" class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-slate-600">
            {{ devices.length === 1 ? '¿Quitarlo y desactivar la verificación?' : '¿Quitar este dispositivo?' }}
          </span>
          <BtnApp type="button" variant="danger" size="sm" :loading="isBusy" loading-text="Quitando..." @click="handleRemove(device)">
            Sí, quitar
          </BtnApp>
          <BtnApp type="button" variant="ghost" size="sm" :disabled="isBusy" @click="removingId = null">No</BtnApp>
        </div>
        <BtnApp
          v-else
          type="button"
          variant="ghost"
          size="sm"
          :aria-label="`Quitar ${device.name}`"
          @click="removingId = device.id"
        >
          Quitar
        </BtnApp>
      </li>
    </ul>
    <p v-if="devices.length === 1 && !isNaming && !enrollment" class="mt-3 text-sm text-slate-500">
      Agrega un segundo dispositivo como respaldo: si pierdes el único que tienes, no podrás entrar por tu cuenta.
    </p>

    <!-- Paso 1: nombre -->
    <form v-if="isNaming" class="mt-6 max-w-md space-y-4" @submit.prevent="handleEnroll">
      <FormInput
        id="mfa-device-name"
        v-model="deviceName"
        label="Nombre del dispositivo"
        hint="Te sirve para reconocerlo si registras más de uno."
        :maxlength="40"
        size="md"
        required
      />
      <div class="flex gap-3">
        <BtnApp type="submit" variant="primary" size="md" :loading="isBusy" loading-text="Preparando...">Continuar</BtnApp>
        <BtnApp type="button" variant="ghost" size="md" :disabled="isBusy" @click="resetForm">Cancelar</BtnApp>
      </div>
    </form>

    <!-- Paso 2: escanear y confirmar -->
    <form v-if="enrollment" class="mt-6 grid gap-6 sm:grid-cols-[auto_1fr]" @submit.prevent="handleConfirm">
      <img :src="qrDataUrl" width="192" height="192" alt="Código QR para tu app de autenticación" class="rounded-xl border border-slate-200">
      <div class="max-w-md space-y-4">
        <ol class="list-decimal space-y-1 pl-5 text-slate-600">
          <li>Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
          <li>Escanea el código QR.</li>
          <li>Escribe aquí el código de 6 dígitos que aparece.</li>
        </ol>
        <p class="text-sm text-slate-500">
          ¿No puedes escanearlo? Escribe esta clave en tu app:
          <code class="mt-1 block break-all rounded-lg bg-slate-100 px-3 py-2 text-slate-700">{{ formatTotpSecret(enrollment.secret) }}</code>
        </p>
        <FormInput
          id="mfa-enroll-code"
          v-model="code"
          label="Código"
          placeholder="123456"
          autocomplete="one-time-code"
          inputmode="numeric"
          size="md"
          required
        />
        <p class="text-sm text-slate-500">Al confirmar se cierra tu sesión en los demás dispositivos.</p>
        <div class="flex gap-3">
          <BtnApp type="submit" variant="primary" size="md" :loading="isBusy" loading-text="Confirmando...">Confirmar</BtnApp>
          <BtnApp type="button" variant="ghost" size="md" :disabled="isBusy" @click="handleCancelEnrollment">Cancelar</BtnApp>
        </div>
      </div>
    </form>
  </section>
</template>
