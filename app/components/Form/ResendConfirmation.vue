<script setup lang="ts">
import { RESEND_COOLDOWN_SECONDS, resendSecondsLeft } from '~/utils/confirmationResend'

/**
 * «Reenviar correo» de confirmación (TRY-163): después del registro, al iniciar sesión sin confirmar y en
 * `/confirm` con un enlace vencido. El aviso es el mismo exista o no la cuenta.
 */
interface Props {
  /** Correo ya conocido. Sin él se pide en pantalla. */
  email?: string
  /** Destino que se abre después de confirmar. */
  redirect?: unknown
  /** Acaba de salir un correo: la espera empieza desde ya. */
  justSent?: boolean
}

const props = withDefaults(defineProps<Props>(), { email: '', redirect: undefined, justSent: false })

const { resendConfirmation } = useSupabaseAuth()

const typedEmail = ref('')
const isSending = ref(false)
const wasSent = ref(false)
const errorMessage = ref<string | null>(null)
const secondsLeft = ref(0)

let availableAt = 0
let timer: ReturnType<typeof setInterval> | null = null

const stopTimer = () => {
  if (timer) clearInterval(timer)
  timer = null
}

// Se compara contra la hora, no se descuenta: el navegador frena los intervalos de una pestaña en segundo plano.
const tick = () => {
  secondsLeft.value = resendSecondsLeft(availableAt, Date.now())
  if (secondsLeft.value === 0) stopTimer()
}

const startCooldown = () => {
  stopTimer()
  availableAt = Date.now() + RESEND_COOLDOWN_SECONDS * 1000
  timer = setInterval(tick, 1000)
  tick()
}

onMounted(() => { if (props.justSent) startCooldown() })
onBeforeUnmount(stopTimer)

const resend = async () => {
  const email = (props.email || typedEmail.value).trim()
  if (!email || isSending.value || secondsLeft.value > 0) return
  isSending.value = true
  wasSent.value = false
  errorMessage.value = null
  try {
    const { success, error } = await resendConfirmation(email, props.redirect)
    if (!success) {
      errorMessage.value = error
      return
    }
    wasSent.value = true
    startCooldown()
  } catch (err) {
    console.error('Resend confirmation error:', err)
    errorMessage.value = 'No se pudo pedir el correo. Intenta de nuevo.'
  } finally {
    isSending.value = false
  }
}
</script>

<template>
  <form class="space-y-3 text-left" @submit.prevent="resend">
    <FormInput
      v-if="!email"
      id="resend-email"
      v-model="typedEmail"
      type="email"
      label="Correo con el que te registraste"
      placeholder="tu@email.com"
      required
    />
    <BtnApp
      type="submit"
      variant="secondary"
      size="md"
      :loading="isSending"
      :disabled="secondsLeft > 0"
      loading-text="Enviando..."
      block
    >
      {{ secondsLeft > 0 ? `Reenviar correo en ${secondsLeft} s` : 'Reenviar correo' }}
    </BtnApp>
    <p v-if="wasSent" class="text-sm text-emerald-700" role="status">
      Si ese correo tiene una cuenta por confirmar, el enlace llegará en unos minutos. Revisa también la carpeta de
      correo no deseado.
    </p>
    <p v-if="errorMessage" class="text-sm text-red-700" role="alert">{{ errorMessage }}</p>
  </form>
</template>
