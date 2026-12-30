<script setup lang="ts">
import { PASSWORD_MIN_LENGTH, newPasswordError } from '~/utils/password'

const authStore = useAuthStore()
const { changePassword } = useSupabaseAuth()

const isOpen = ref(false)
const isSaving = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

const close = (): void => {
  isOpen.value = false
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  errorMessage.value = null
}

const handleOpen = (): void => {
  successMessage.value = null
  isOpen.value = true
}

const handleSubmit = async (): Promise<void> => {
  if (isSaving.value) return
  errorMessage.value = newPasswordError(newPassword.value, confirmPassword.value)
  if (errorMessage.value) return

  isSaving.value = true
  try {
    const { success, error, otherSessionsClosed } = await changePassword(currentPassword.value, newPassword.value)
    if (!success) {
      errorMessage.value = error
      return
    }
    close()
    successMessage.value = otherSessionsClosed
      ? 'Contraseña actualizada. Cerramos tu sesión en los demás dispositivos.'
      : 'Contraseña actualizada, pero no pudimos cerrar tu sesión en los demás dispositivos. Ciérrala en cada uno.'
  } catch (err) {
    console.error('Change password error:', err)
    errorMessage.value = 'Ocurrió un error inesperado. Intenta de nuevo.'
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <section class="bg-white rounded-2xl shadow-lg shadow-slate-200/50 p-6 sm:p-8" aria-labelledby="change-password-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl">
        <h2 id="change-password-title" class="text-xl font-bold text-slate-800">Contraseña</h2>
        <p class="mt-2 text-slate-500">
          Al cambiarla se cierra tu sesión en los demás dispositivos. En este sigues dentro.
        </p>
      </div>
      <BtnApp v-if="!isOpen" type="button" variant="secondary" size="md" @click="handleOpen">Cambiar contraseña</BtnApp>
    </div>

    <p v-if="successMessage" role="status" class="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
      {{ successMessage }}
    </p>
    <p v-if="errorMessage" role="alert" class="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {{ errorMessage }}
    </p>

    <form v-if="isOpen" class="mt-6 max-w-md space-y-4" @submit.prevent="handleSubmit">
      <!-- Para que el gestor de contraseñas sepa qué cuenta actualizar -->
      <input type="text" name="username" autocomplete="username" :value="authStore.user?.email ?? ''" class="hidden" readonly>
      <FormInput
        id="current-password"
        v-model="currentPassword"
        type="password"
        label="Contraseña actual"
        autocomplete="current-password"
        size="md"
        required
      />
      <FormInput
        id="profile-new-password"
        v-model="newPassword"
        type="password"
        label="Contraseña nueva"
        :hint="`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`"
        autocomplete="new-password"
        size="md"
        required
      />
      <FormInput
        id="profile-confirm-password"
        v-model="confirmPassword"
        type="password"
        label="Confirmar contraseña nueva"
        autocomplete="new-password"
        size="md"
        required
      />
      <p class="text-sm text-slate-500">
        ¿No recuerdas la actual? Cierra sesión y usa «¿Olvidaste tu contraseña?» en el inicio de sesión.
      </p>
      <div class="flex gap-3">
        <BtnApp type="submit" variant="primary" size="md" :loading="isSaving" loading-text="Guardando...">Guardar contraseña</BtnApp>
        <BtnApp type="button" variant="ghost" size="md" :disabled="isSaving" @click="close">Cancelar</BtnApp>
      </div>
    </form>
  </section>
</template>
