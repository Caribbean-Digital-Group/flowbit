<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type {
  NotificationOutboxRow,
  NotificationPlatformStatus,
  SmtpPasswordStatus,
  TestEmailResult
} from '~/composables/useNotificationSettings'
import {
  createEmptyNotificationSettingsForm,
  formToSettingsColumns,
  NOTIFICATION_EVENT_GROUP_LABELS,
  NOTIFICATION_EVENT_LABELS,
  NOTIFICATION_EVENTS,
  NOTIFICATION_STATUS_LABELS,
  NOTIFICATION_STATUS_VARIANTS,
  parseNotificationPayload,
  settingsRowToForm,
  SMTP_PRESETS,
  SMTP_SECURITY_LABELS,
  type NotificationEventGroup,
  type NotificationOutboxEvent,
  type NotificationOutboxStatus,
  type NotificationSettingsForm,
  type SmtpPreset,
  type SmtpSecurity
} from '~/utils/notifications'

definePageMeta({ layout: 'admin' })

useHead({ title: 'Notificaciones por correo · Flowbit' })

const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, companies } = storeToRefs(authStore)
const api = useNotificationSettings()

const form = ref<NotificationSettingsForm>(createEmptyNotificationSettingsForm())
const savedSnapshot = ref('')
const platform = ref<NotificationPlatformStatus | null>(null)
const passwordStatus = ref<SmtpPasswordStatus>({ passwordSet: false, updatedAt: null })
const newPassword = ref('')
const changingPassword = ref(false)
const outbox = shallowRef<NotificationOutboxRow[]>([])

const isLoading = ref(true)
const isSaving = ref(false)
const isTesting = ref(false)
const errors = ref<string[]>([])
const successMessage = ref('')
const testResult = ref<TestEmailResult | null>(null)
const retryError = ref<string | null>(null)

const isAdmin = computed(() => {
  const role = companies.value.find(c => c.company.id === selectedCompanyId.value)?.role
  return role === 'owner' || role === 'admin'
})

const companyEmail = computed(() => selectedCompany.value?.email?.trim() || '')
const isDirty = computed(() => JSON.stringify(form.value) !== savedSnapshot.value || newPassword.value !== '')
const usesCompanyEmail = computed(() => form.value.recipientsText.trim() === '')
const hasRecipients = computed(() => !usesCompanyEmail.value || companyEmail.value !== '')

const eventGroups = computed(() => {
  const groups = new Map<NotificationEventGroup, typeof NOTIFICATION_EVENTS>()
  for (const ev of NOTIFICATION_EVENTS) {
    groups.set(ev.group, [...(groups.get(ev.group) ?? []), ev])
  }
  return [...groups.entries()].map(([key, events]) => ({ key, label: NOTIFICATION_EVENT_GROUP_LABELS[key], events }))
})

const securityOptions = (Object.keys(SMTP_SECURITY_LABELS) as SmtpSecurity[])
  .map(value => ({ value, label: SMTP_SECURITY_LABELS[value] }))

const activePreset = computed<SmtpPreset | null>(() =>
  SMTP_PRESETS.find(p => p.host === form.value.smtpHost.trim().toLowerCase()) ?? null)

const applyPreset = (preset: SmtpPreset): void => {
  form.value.smtpHost = preset.host
  form.value.smtpPort = preset.port
  form.value.smtpSecurity = preset.security
}

const toggleEvent = (key: NotificationSettingsForm['events'][number]): void => {
  const events = form.value.events
  form.value.events = events.includes(key) ? events.filter(e => e !== key) : [...events, key]
}

const smtpPort = computed<number | string>({
  get: () => form.value.smtpPort ?? '',
  set: (value) => {
    const n = Number(value)
    form.value.smtpPort = Number.isInteger(n) && n > 0 ? n : null
  }
})

const formatDateTime = (value: string | null): string =>
  value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

const statusOf = (row: NotificationOutboxRow): NotificationOutboxStatus =>
  (row.status in NOTIFICATION_STATUS_LABELS ? row.status : 'pending') as NotificationOutboxStatus

const eventLabel = (row: NotificationOutboxRow): string =>
  NOTIFICATION_EVENT_LABELS[row.event_type as NotificationOutboxEvent] ?? row.event_type

const headlineOf = (row: NotificationOutboxRow): string => parseNotificationPayload(row.payload).headline
const pathOf = (row: NotificationOutboxRow): string | null => parseNotificationPayload(row.payload).path

const loadOutbox = async (companyId: string): Promise<void> => {
  outbox.value = await api.getOutbox(companyId)
}

const load = async (): Promise<void> => {
  const companyId = selectedCompanyId.value
  errors.value = []
  successMessage.value = ''
  testResult.value = null
  newPassword.value = ''
  changingPassword.value = false
  if (!companyId || !isAdmin.value) {
    isLoading.value = false
    return
  }
  isLoading.value = true
  const [row, status, pwd] = await Promise.all([
    api.getSettings(companyId),
    platform.value ? Promise.resolve(platform.value) : api.getPlatformStatus(),
    api.getSmtpPasswordStatus(companyId),
    loadOutbox(companyId)
  ])
  if (companyId !== selectedCompanyId.value) return
  platform.value = status
  passwordStatus.value = pwd
  form.value = settingsRowToForm(row)
  // Sin servidor de Flowbit en esta instalación, el formulario arranca en SMTP propio.
  if (!row && status && !status.platform_available) form.value.deliveryMode = 'smtp'
  savedSnapshot.value = JSON.stringify(form.value)
  isLoading.value = false
}

/** Guarda ajustes y, si se escribió, la contraseña. Devuelve `true` si todo salió bien. */
const save = async (): Promise<boolean> => {
  const companyId = selectedCompanyId.value
  if (!companyId) return false
  errors.value = []
  successMessage.value = ''

  const { columns, errors: validation } = formToSettingsColumns(form.value)
  if (!columns) {
    errors.value = validation
    return false
  }
  if (form.value.deliveryMode === 'smtp' && form.value.smtpUsername.trim()
      && !passwordStatus.value.passwordSet && !newPassword.value) {
    errors.value = ['Escribe la contraseña del servidor SMTP.']
    return false
  }

  isSaving.value = true
  const saveError = await api.saveSettings(companyId, columns)
  if (saveError) {
    errors.value = [saveError]
    isSaving.value = false
    return false
  }
  if (newPassword.value) {
    const pwdError = await api.saveSmtpPassword(companyId, newPassword.value)
    if (pwdError) {
      errors.value = [pwdError]
      isSaving.value = false
      return false
    }
    newPassword.value = ''
    changingPassword.value = false
    passwordStatus.value = await api.getSmtpPasswordStatus(companyId)
  }
  form.value = settingsRowToForm(await api.getSettings(companyId))
  savedSnapshot.value = JSON.stringify(form.value)
  isSaving.value = false
  return true
}

const handleSave = async (): Promise<void> => {
  if (await save()) {
    successMessage.value = form.value.enabled
      ? 'Notificaciones guardadas. Los avisos se envían en unos minutos después de cada evento.'
      : 'Configuración guardada. Los avisos por correo están apagados.'
  }
}

const handleCancel = (): void => {
  form.value = JSON.parse(savedSnapshot.value) as NotificationSettingsForm
  newPassword.value = ''
  changingPassword.value = false
  errors.value = []
}

const handleRemovePassword = async (): Promise<void> => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  const err = await api.saveSmtpPassword(companyId, null)
  if (err) {
    errors.value = [err]
    return
  }
  passwordStatus.value = { passwordSet: false, updatedAt: null }
}

const handleTest = async (): Promise<void> => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  testResult.value = null
  // La prueba usa la configuración guardada: se guarda primero si hay cambios.
  if (isDirty.value && !(await save())) return
  isTesting.value = true
  testResult.value = await api.sendTest(companyId)
  await loadOutbox(companyId)
  isTesting.value = false
}

const handleRetry = async (row: NotificationOutboxRow): Promise<void> => {
  retryError.value = await api.retry(row.id)
  const companyId = selectedCompanyId.value
  if (!retryError.value && companyId) await loadOutbox(companyId)
}

watch([selectedCompanyId, isAdmin], () => { void load() }, { immediate: true })
</script>

<template>
  <div class="max-w-5xl mx-auto space-y-6">
    <!-- Encabezado -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">Notificaciones por correo</h1>
        <p class="mt-1 text-sm text-slate-500">
          Recibe un correo cuando entra un cobro, se envía una solicitud de aprobación o se registra un gasto,
          con un botón para abrir el registro en Flowbit.
        </p>
      </div>
      <NuxtLink
        to="/manual/email-notifications"
        class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
        Guía
      </NuxtLink>
    </div>

    <div v-if="!isAdmin" class="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-800">
      Solo el owner o un admin de la empresa pueden configurar las notificaciones por correo.
    </div>

    <div v-else-if="isLoading" class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-10 text-center text-sm text-slate-500">
      Cargando notificaciones…
    </div>

    <template v-else>
      <!-- Mensajes -->
      <div v-if="errors.length" class="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
        <p v-for="err in errors" :key="err">{{ err }}</p>
      </div>
      <div v-if="successMessage" class="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-700">
        {{ successMessage }}
      </div>
      <div
        v-if="platform && !platform.dispatcher_available"
        class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800"
      >
        Esta instalación no tiene configurado el envío en el servidor (falta <code>SUPABASE_SECRET_KEY</code>):
        los avisos se guardan en cola y salen cuando se configure.
      </div>

      <!-- 1. Activación y destinatarios -->
      <section class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-6 space-y-5">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-800">Avisos por correo</h2>
            <p class="text-sm text-slate-500">Actívalos para que la empresa reciba un correo con cada evento elegido.</p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="form.enabled"
            aria-label="Activar avisos por correo"
            class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors"
            :class="form.enabled ? 'bg-gradient-to-r from-indigo-500 to-violet-600' : 'bg-slate-300'"
            @click="form.enabled = !form.enabled"
          >
            <span
              class="inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform"
              :class="form.enabled ? 'translate-x-6' : 'translate-x-1'"
            />
          </button>
        </div>

        <FormTextArea
          v-model="form.recipientsText"
          label="Destinatarios"
          :rows="2"
          placeholder="Deja vacío para usar el correo de la empresa, o escribe varios separados por coma"
          :hint="usesCompanyEmail
            ? (companyEmail ? `Se usará el correo de la empresa: ${companyEmail}` : 'La empresa no tiene correo registrado.')
            : 'Hasta 10 correos, separados por coma o salto de línea.'"
        />
        <p v-if="!hasRecipients" class="text-sm text-amber-700">
          Agrega destinatarios o registra el correo de la empresa en
          <NuxtLink to="/admin/settings" class="font-medium underline">Configuración de Empresa</NuxtLink>.
        </p>
      </section>

      <!-- 2. Eventos -->
      <section class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-6 space-y-5">
        <div>
          <h2 class="text-lg font-semibold text-slate-800">Qué avisar</h2>
          <p class="text-sm text-slate-500">Elige los eventos que generan un correo.</p>
        </div>
        <div class="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <div v-for="group in eventGroups" :key="group.key" class="space-y-3">
            <h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ group.label }}</h3>
            <label
              v-for="ev in group.events"
              :key="ev.key"
              class="flex gap-3 rounded-xl border p-3 cursor-pointer transition-colors"
              :class="form.events.includes(ev.key) ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'"
            >
              <input
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                :checked="form.events.includes(ev.key)"
                @change="toggleEvent(ev.key)"
              >
              <span>
                <span class="block text-sm font-medium text-slate-800">{{ ev.label }}</span>
                <span class="block text-xs text-slate-500">{{ ev.description }}</span>
              </span>
            </label>
          </div>
        </div>
      </section>

      <!-- 3. Servidor de correo -->
      <section class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-6 space-y-5">
        <div>
          <h2 class="text-lg font-semibold text-slate-800">Servidor de correo</h2>
          <p class="text-sm text-slate-500">Por dónde salen los avisos.</p>
        </div>

        <div class="grid gap-3 md:grid-cols-2">
          <button
            type="button"
            class="text-left rounded-xl border-2 p-4 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            :class="form.deliveryMode === 'platform' ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'"
            :disabled="!platform?.platform_available"
            @click="form.deliveryMode = 'platform'"
          >
            <span class="block text-sm font-semibold text-slate-800">Servidor de Flowbit (recomendado)</span>
            <span class="block mt-1 text-xs text-slate-500">
              <template v-if="platform?.platform_available">
                Sin configurar nada. Hasta {{ platform.platform_daily_limit }} correos al día por empresa.
                Las respuestas llegan al correo de la empresa.
              </template>
              <template v-else>No está disponible en esta instalación: usa tu propio servidor.</template>
            </span>
          </button>
          <button
            type="button"
            class="text-left rounded-xl border-2 p-4 transition-colors"
            :class="form.deliveryMode === 'smtp' ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'"
            @click="form.deliveryMode = 'smtp'"
          >
            <span class="block text-sm font-semibold text-slate-800">Mi propio servidor (SMTP)</span>
            <span class="block mt-1 text-xs text-slate-500">
              Los correos salen desde tu dominio o tu cuenta (Gmail, Outlook, Zoho…), sin límite de Flowbit.
            </span>
          </button>
        </div>

        <div v-if="form.deliveryMode === 'smtp'" class="space-y-5 border-t border-slate-100 pt-5">
          <div>
            <p class="text-sm font-medium text-slate-700 mb-2">Elige tu proveedor para llenar los datos del servidor</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="preset in SMTP_PRESETS"
                :key="preset.key"
                type="button"
                class="px-3 py-1.5 rounded-xl text-sm border transition-colors"
                :class="activePreset?.key === preset.key ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-300 text-slate-700 hover:bg-slate-50'"
                @click="applyPreset(preset)"
              >
                {{ preset.label }}
              </button>
            </div>
            <p v-if="activePreset" class="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{{ activePreset.help }}</p>
          </div>

          <div class="grid gap-4 md:grid-cols-3">
            <div class="md:col-span-2">
              <FormInput v-model="form.smtpHost" label="Servidor SMTP" placeholder="smtp.tudominio.com" required />
            </div>
            <FormInput v-model="smtpPort" type="number" label="Puerto" placeholder="587" required />
          </div>
          <FormSelect v-model="form.smtpSecurity" :options="securityOptions" label="Cifrado" />
          <div class="grid gap-4 md:grid-cols-2">
            <FormInput v-model="form.smtpUsername" label="Usuario" placeholder="avisos@tudominio.com" autocomplete="off" />
            <div>
              <template v-if="passwordStatus.passwordSet && !changingPassword">
                <p class="block text-sm font-medium text-slate-700 mb-1.5">Contraseña</p>
                <div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
                  <span class="text-emerald-700 font-medium">Guardada y cifrada</span>
                  <button type="button" class="ml-auto text-indigo-600 hover:underline" @click="changingPassword = true">Cambiar</button>
                  <button type="button" class="text-red-600 hover:underline" @click="handleRemovePassword">Quitar</button>
                </div>
              </template>
              <FormInput
                v-else
                v-model="newPassword"
                type="password"
                label="Contraseña"
                autocomplete="new-password"
                :hint="platform?.custom_smtp_available === false
                  ? 'Esta instalación no puede guardar contraseñas (falta NOTIFICATIONS_ENCRYPTION_KEY).'
                  : 'Se guarda cifrada y nunca se vuelve a mostrar.'"
              />
            </div>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <FormInput
              v-model="form.smtpFromEmail"
              type="email"
              label="Correo remitente"
              placeholder="avisos@tudominio.com"
              hint="Debe estar autorizado en tu servidor (normalmente, el mismo que el usuario)."
              required
            />
            <FormInput
              v-model="form.smtpFromName"
              label="Nombre del remitente"
              :placeholder="selectedCompany?.name ?? 'Mi empresa'"
            />
          </div>
        </div>

        <FormInput
          v-model="form.replyTo"
          type="email"
          label="Responder a (opcional)"
          :placeholder="companyEmail || 'contacto@tudominio.com'"
          hint="Adónde llegan las respuestas a los avisos. Vacío = correo de la empresa."
        />
      </section>

      <!-- Acciones -->
      <div class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div
          v-if="testResult"
          class="flex-1 min-w-0 text-sm"
          :class="testResult.status === 'sent' ? 'text-emerald-700' : testResult.status === 'queued' ? 'text-slate-600' : 'text-red-700'"
        >
          {{ testResult.message }}
        </div>
        <div v-else class="flex-1 min-w-0 text-xs text-slate-500">
          El correo de prueba usa la configuración guardada (se guarda antes si hay cambios) y se envía aunque los avisos estén apagados.
        </div>
        <div class="flex flex-wrap sm:flex-nowrap gap-3 justify-end shrink-0">
          <BtnApp v-if="isDirty" variant="ghost" label="Descartar cambios" :disabled="isSaving" @click="handleCancel" />
          <BtnApp
            variant="secondary"
            label="Enviar correo de prueba"
            loading-text="Enviando…"
            :loading="isTesting"
            :disabled="isSaving || !hasRecipients"
            @click="handleTest"
          />
          <BtnApp
            variant="primary"
            label="Guardar"
            loading-text="Guardando…"
            :loading="isSaving"
            :disabled="!isDirty"
            @click="handleSave"
          />
        </div>
      </div>

      <!-- 4. Historial -->
      <section class="rounded-2xl bg-white shadow-lg shadow-slate-200/50 p-6 space-y-4">
        <div class="flex items-center justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-800">Historial de envíos</h2>
            <p class="text-sm text-slate-500">Últimos 50 avisos. Se conservan 90 días.</p>
          </div>
          <BtnApp variant="ghost" size="sm" label="Actualizar" @click="selectedCompanyId && loadOutbox(selectedCompanyId)" />
        </div>

        <p v-if="retryError" role="alert" class="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{{ retryError }}</p>

        <p v-if="outbox.length === 0" class="text-sm text-slate-500 py-6 text-center">
          Aún no hay avisos. Aparecerán aquí en cuanto ocurra un evento activado.
        </p>
        <div v-else class="overflow-x-auto">
          <table class="min-w-full text-sm">
            <thead>
              <tr class="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                <th class="py-2 pr-4 font-semibold">Fecha</th>
                <th class="py-2 pr-4 font-semibold">Aviso</th>
                <th class="py-2 pr-4 font-semibold">Para</th>
                <th class="py-2 pr-4 font-semibold">Estado</th>
                <th class="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in outbox" :key="row.id" class="border-b border-slate-50 align-top">
                <td class="py-3 pr-4 whitespace-nowrap text-slate-600">{{ formatDateTime(row.created_at) }}</td>
                <td class="py-3 pr-4">
                  <p class="font-medium text-slate-800">{{ headlineOf(row) }}</p>
                  <p class="text-xs text-slate-500">{{ eventLabel(row) }}</p>
                  <p v-if="row.last_error && row.status !== 'sent'" class="mt-1 text-xs text-red-600 max-w-md">{{ row.last_error }}</p>
                </td>
                <td class="py-3 pr-4 text-xs text-slate-600">{{ row.recipients.join(', ') || '—' }}</td>
                <td class="py-3 pr-4">
                  <span
                    class="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold"
                    :class="{
                      'bg-indigo-100 text-indigo-700': NOTIFICATION_STATUS_VARIANTS[statusOf(row)] === 'primary',
                      'bg-emerald-100 text-emerald-700': NOTIFICATION_STATUS_VARIANTS[statusOf(row)] === 'success',
                      'bg-amber-100 text-amber-700': NOTIFICATION_STATUS_VARIANTS[statusOf(row)] === 'warning',
                      'bg-red-100 text-red-700': NOTIFICATION_STATUS_VARIANTS[statusOf(row)] === 'danger'
                    }"
                  >
                    {{ NOTIFICATION_STATUS_LABELS[statusOf(row)] }}
                  </span>
                </td>
                <td class="py-3 text-right whitespace-nowrap space-x-3">
                  <NuxtLink v-if="pathOf(row) && row.event_type !== 'test'" :to="pathOf(row)!" class="text-indigo-600 hover:underline">Abrir</NuxtLink>
                  <button
                    v-if="row.status === 'failed' || row.status === 'skipped'"
                    type="button"
                    class="text-indigo-600 hover:underline"
                    @click="handleRetry(row)"
                  >
                    Reintentar
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
