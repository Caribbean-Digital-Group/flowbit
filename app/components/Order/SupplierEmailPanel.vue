<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Tables } from '~/types/database.types'
import type { TestEmailResult } from '~/composables/useNotificationSettings'
import type { PurchaseOrderEmailDefaults } from '~/composables/usePurchaseOrderEmail'
import {
  DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE,
  PURCHASE_ORDER_EMAIL_MESSAGE_MAX,
  validatePurchaseOrderEmail
} from '~/utils/purchaseOrderEmail'

/**
 * «Enviar al proveedor» de una orden de compra confirmada (TRY-145). La base valida
 * destinatario, estado y límites; aquí solo se adelantan los errores más comunes.
 */
interface Props {
  orderId: string
  companyId: string
  /** Archivada o cancelada: solo se consulta a quién se envió. */
  readonly?: boolean
}

const props = withDefaults(defineProps<Props>(), { readonly: false })

const { isSelectedCompanyAdmin } = storeToRefs(useAuthStore())
const { lastError, getSentEmails, getDefaults, queueEmail } = usePurchaseOrderEmail()
const { dispatchNow } = useNotificationSettings()

const sent = ref<Tables<'order_supplier_email'>[]>([])
const defaults = ref<PurchaseOrderEmailDefaults | null>(null)
const recipient = ref('')
const message = ref(DEFAULT_PURCHASE_ORDER_EMAIL_MESSAGE)
const isOpen = ref(false)
const isPreparing = ref(false)
const isSending = ref(false)
const error = ref<string | null>(null)
const result = ref<TestEmailResult | null>(null)

const lastSent = computed(() => sent.value[0] ?? null)

const loadSent = async () => {
  const { orderId, companyId } = props
  const rows = await getSentEmails(orderId, companyId)
  if (orderId === props.orderId && companyId === props.companyId) sent.value = rows
}

watch(() => [props.orderId, props.companyId], () => {
  sent.value = []
  isOpen.value = false
  result.value = null
  error.value = null
  void loadSent()
}, { immediate: true })

const openForm = async () => {
  result.value = null
  error.value = null
  isPreparing.value = true
  try {
    defaults.value = await getDefaults(props.orderId)
    if (!defaults.value) {
      error.value = 'No se pudo preparar el envío. Intenta de nuevo.'
      return
    }
    recipient.value = lastSent.value?.recipient ?? defaults.value.recipient ?? ''
    isOpen.value = true
  } finally {
    isPreparing.value = false
  }
}

const handleSend = async () => {
  if (isSending.value) return
  result.value = null
  error.value = validatePurchaseOrderEmail(recipient.value, message.value)
  if (error.value) return

  isSending.value = true
  try {
    const id = await queueEmail(props.orderId, recipient.value, message.value)
    if (!id) {
      error.value = lastError.value
      return
    }
    result.value = await dispatchNow(id, `Orden enviada a ${recipient.value.trim()}.`, 'No se pudo enviar la orden.')
    isOpen.value = false
    if (result.value.status === 'sent') await loadSent()
  } finally {
    isSending.value = false
  }
}

const formatDateTime = (value: string): string =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
</script>

<template>
  <section
    v-if="!readonly || lastSent"
    class="rounded-2xl border border-slate-100 bg-white p-5 shadow-lg shadow-slate-200/50"
    aria-labelledby="supplier-email-title"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 id="supplier-email-title" class="text-sm font-bold text-slate-800">Envío al proveedor</h3>
        <p class="mt-1 text-sm text-slate-500">
          <template v-if="lastSent">
            Enviada a <span class="font-medium text-slate-700">{{ lastSent.recipient }}</span>
            el {{ formatDateTime(lastSent.created_at) }}<template v-if="lastSent.actor_name"> por {{ lastSent.actor_name }}</template>.
          </template>
          <template v-else>Manda la orden por correo, con sus productos, precios y condiciones.</template>
        </p>
      </div>
      <BtnApp
        v-if="!readonly && !isOpen"
        size="sm"
        :variant="lastSent ? 'secondary' : 'primary'"
        :label="lastSent ? 'Enviar de nuevo' : 'Enviar al proveedor'"
        :loading="isPreparing"
        @click="openForm"
      />
    </div>

    <details v-if="sent.length > 1" class="mt-3 text-sm text-slate-500">
      <summary class="cursor-pointer font-medium text-indigo-600">Ver los {{ sent.length }} envíos</summary>
      <ul class="mt-2 space-y-1">
        <li v-for="email in sent" :key="email.id">{{ formatDateTime(email.created_at) }} · {{ email.recipient }}</li>
      </ul>
    </details>

    <template v-if="isOpen && defaults">
      <div v-if="!defaults.enabled" class="mt-4 space-y-2 text-sm text-slate-600">
        <p class="font-medium text-slate-800">El envío por correo está desactivado</p>
        <p v-if="isSelectedCompanyAdmin">
          Activa «Avisos por correo» en
          <NuxtLink to="/admin/notifications" class="font-medium text-indigo-600 hover:underline">Notificaciones</NuxtLink>
          para mandar órdenes desde aquí. Mientras tanto, imprímela desde el menú.
        </p>
        <p v-else>
          Pide a un owner o admin que active «Avisos por correo» en Sistema → Notificaciones. Mientras tanto, imprímela desde el menú.
        </p>
      </div>

      <form v-else class="mt-4 space-y-3" novalidate @submit.prevent="handleSend">
        <FormInput
          id="supplier-email-recipient"
          v-model="recipient"
          type="email"
          label="Correo del proveedor"
          placeholder="ventas@proveedor.com"
          autocomplete="off"
          size="sm"
          required
        />
        <FormTextArea
          id="supplier-email-message"
          v-model="message"
          label="Mensaje"
          hint="Los productos, el total y las condiciones se agregan solos. Las notas internas no se envían."
          :rows="3"
          :maxlength="PURCHASE_ORDER_EMAIL_MESSAGE_MAX"
          show-count
        />
        <div class="flex flex-wrap gap-2">
          <BtnApp type="submit" size="sm" label="Enviar orden" :loading="isSending" />
          <BtnApp type="button" size="sm" variant="ghost" label="Cerrar" :disabled="isSending" @click="isOpen = false" />
        </div>
      </form>
    </template>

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
  </section>
</template>
