import type { CrmLeadFormData } from '~/components/CrmLead/Form.vue'
import type { Tables } from '~/types/database.types'
import { leadContactDraft } from '~/utils/crmLeadContact'
import { buildMatchIndex, findSimilarPartners } from '~/utils/partnerDuplicates'

/**
 * Contacto vinculado a un lead (TRY-156): opciones del selector, aviso de contactos parecidos y alta
 * rápida con los datos del lead. Lo comparten las páginas de alta y detalle.
 */
export const useCrmLeadContact = (
  formData: Ref<CrmLeadFormData>,
  companyId: Ref<string | null>,
  errorMessage: Ref<string | null>
) => {
  const { createPartner } = usePartner()

  /** Todos los contactos de la empresa: los archivados también cuentan como parecidos. */
  const contacts = shallowRef<Tables<'partner'>[]>([])
  const isCreatingPartner = ref(false)

  const partnerOptions = computed(() => contacts.value
    // El vinculado se conserva en la lista aunque esté archivado; si no, el campo se vería vacío.
    .filter(p => p.active !== false || p.id === formData.value.partner_id)
    .map(p => ({ value: p.id, label: p.display_name?.trim() || p.name?.trim() || p.id })))

  const contactIndex = computed(() => buildMatchIndex(contacts.value))
  const similarContacts = computed(() => {
    const draft = formData.value.partner_id ? null : leadContactDraft(formData.value)
    return draft ? findSimilarPartners(contactIndex.value, draft) : []
  })

  const linkContact = (partner: Tables<'partner'>): void => {
    formData.value.partner_id = partner.id
    errorMessage.value = null
  }

  const createContact = async (): Promise<void> => {
    if (!companyId.value || isCreatingPartner.value) return
    const draft = leadContactDraft(formData.value)
    if (!draft) {
      errorMessage.value = 'Ingresa el nombre del contacto o la empresa antes de crear el contacto.'
      return
    }

    isCreatingPartner.value = true
    errorMessage.value = null
    try {
      const created = await createPartner(companyId.value, draft)
      if (!created) {
        errorMessage.value = 'No se pudo crear el contacto. Verifica tus permisos.'
        return
      }
      contacts.value = [...contacts.value, created]
      formData.value.partner_id = created.id
    } finally {
      isCreatingPartner.value = false
    }
  }

  return { contacts, partnerOptions, similarContacts, isCreatingPartner, linkContact, createContact }
}
