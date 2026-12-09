import { storeToRefs } from 'pinia'
import type { MenuOption } from '~/components/CardSheet.vue'
import type { NotificationEntityType, TestEmailResult } from '~/composables/useNotificationSettings'

const ICON_MAIL_RESEND = 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'

/**
 * Opción «Reenviar notificación» del menú de un registro que genera avisos por
 * correo (orden, solicitud de aprobación, gasto). TRY-106.
 *
 * Solo aparece para owner/admin (la base lo vuelve a validar). Devuelve la
 * opción lista para `CardSheet` y el resultado para mostrarlo en la página.
 */
export const useNotificationResend = (entityType: NotificationEntityType, entityId: () => string | null | undefined) => {
  const { isSelectedCompanyAdmin } = storeToRefs(useAuthStore())
  const { resendForRecord } = useNotificationSettings()

  const isResending = ref(false)
  const resendResult = ref<TestEmailResult | null>(null)

  const resend = async (): Promise<void> => {
    const id = entityId()
    if (!id || isResending.value) return
    isResending.value = true
    resendResult.value = null
    try {
      resendResult.value = await resendForRecord(entityType, id)
    } finally {
      isResending.value = false
    }
  }

  const resendOption = computed<MenuOption | null>(() => {
    if (!isSelectedCompanyAdmin.value || !entityId()) return null
    return {
      id: 'resend-notification',
      label: isResending.value ? 'Reenviando notificación…' : 'Reenviar notificación',
      icon: ICON_MAIL_RESEND,
      action: () => void resend(),
      disabled: isResending.value,
      divider: true
    }
  })

  const dismissResendResult = (): void => { resendResult.value = null }

  return { resendOption, resendResult, isResending, dismissResendResult }
}
