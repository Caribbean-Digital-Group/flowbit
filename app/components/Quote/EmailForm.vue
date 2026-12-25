<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { TestEmailResult } from '~/composables/useNotificationSettings'
import type { QuoteEmailDefaults } from '~/composables/useOrderQuote'
import { DEFAULT_QUOTE_EMAIL_MESSAGE, QUOTE_EMAIL_MESSAGE_MAX, validateQuoteEmail } from '~/utils/quoteEmail'

/**
 * «Enviar por correo» del panel de cotización (TRY-127). La base valida el
 * destinatario, la vigencia y los límites (`order_quote_send_email`); aquí solo
 * se adelantan los errores más comunes.
 */
interface Props {
  orderId: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** El correo salió: el historial de la cotización cambió. */
  sent: []
  close: []
}>()

const { isSelectedCompanyAdmin } = storeToRefs(useAuthStore())
const { lastError, getQuoteEmailDefaults, queueQuoteEmail } = useOrderQuote()
const { dispatchNow } = useNotificationSettings()

const defaults = ref<QuoteEmailDefaults | null>(null)
const recipient = ref('')
const message = ref(DEFAULT_QUOTE_EMAIL_MESSAGE)
const isLoading = ref(true)
const isSending = ref(false)
const error = ref<string | null>(null)
const result = ref<TestEmailResult | null>(null)

onMounted(async () => {
  defaults.value = await getQuoteEmailDefaults(props.orderId)
  recipient.value = defaults.value?.recipient ?? ''
  if (!defaults.value) error.value = lastError.value ?? 'No se pudo preparar el envío.'
  isLoading.value = false
})

const handleSend = async () => {
  if (isSending.value) return
  result.value = null
  error.value = validateQuoteEmail(recipient.value, message.value)
  if (error.value) return

  isSending.value = true
  try {
    const id = await queueQuoteEmail(props.orderId, recipient.value, message.value)
    if (!id) {
      error.value = lastError.value ?? 'No se pudo enviar la cotización.'
      return
    }
    result.value = await dispatchNow(id, `Cotización enviada a ${recipient.value.trim()}.`, 'No se pudo enviar la cotización.')
    if (result.value.status === 'sent') emit('sent')
  } finally {
    isSending.value = false
  }
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-4">
    <p v-if="isLoading" class="text-sm text-slate-500">Cargando…</p>

    <div v-else-if="defaults && !defaults.enabled" class="space-y-2 text-sm text-slate-600">
      <p class="font-medium text-slate-800">El envío por correo está desactivado</p>
      <p v-if="isSelectedCompanyAdmin">
        Activa «Avisos por correo» en
        <NuxtLink to="/admin/notifications" class="font-medium text-indigo-600 hover:underline">Notificaciones</NuxtLink>
        para mandar cotizaciones desde aquí. Mientras tanto, copia el enlace.
      </p>
      <p v-else>
        Pide a un owner o admin que active «Avisos por correo» en Sistema → Notificaciones. Mientras tanto, copia el enlace.
      </p>
    </div>

    <form v-else-if="defaults" class="space-y-3" novalidate @submit.prevent="handleSend">
      <FormInput
        id="quote-email-recipient"
        v-model="recipient"
        type="email"
        label="Correo del cliente"
        placeholder="cliente@empresa.com"
        autocomplete="off"
        size="sm"
        required
      />
      <FormTextArea
        id="quote-email-message"
        v-model="message"
        label="Mensaje"
        hint="El total, la vigencia y el enlace se agregan solos."
        :rows="3"
        :maxlength="QUOTE_EMAIL_MESSAGE_MAX"
        show-count
      />
      <div class="flex flex-wrap gap-2">
        <BtnApp type="submit" size="sm" label="Enviar cotización" :loading="isSending" />
        <BtnApp type="button" size="sm" variant="ghost" label="Cerrar" :disabled="isSending" @click="emit('close')" />
      </div>
    </form>

    <p v-if="error" role="alert" class="mt-3 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{{ error }}</p>
    <p
      v-if="result"
      role="status"
      class="mt-3 rounded-xl px-4 py-2 text-sm"
      :class="{
        'bg-emerald-50 text-emerald-800': result.status === 'sent',
        'bg-amber-50 text-amber-800': result.status === 'queued' || result.status === 'retry',
        'bg-red-50 text-red-700': result.status === 'failed' || result.status === 'skipped'
      }"
    >
      {{ result.message }}
      <span v-if="result.status === 'retry'">Flowbit lo intentará de nuevo en unos minutos.</span>
    </p>
  </div>
</template>
