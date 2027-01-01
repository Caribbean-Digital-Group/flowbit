/**
 * Del lead ganado al servicio (TRY-171): qué datos del lead pasan al alta del contrato.
 * Lógica pura; la usa `/admin/services/create?lead=<id>`.
 */
import type { CrmLeadView } from '../../types/crm.types'

/** Monedas que ofrece el formulario del servicio. */
const SERVICE_CURRENCIES: readonly string[] = ['MXN', 'USD', 'EUR']

export interface ServiceLeadPrefill {
  name: string
  description: string
  /** Vacío si el lead no tiene contacto: el alta pide elegirlo o crearlo. */
  partner_id: string
  /** `null` = conservar la moneda propuesta. */
  currency: string | null
  /** `null` = conservar el vendedor propuesto (quien crea el servicio). */
  salesperson_partner_id: string | null
}

/**
 * `assignableSellerIds`: personas que quien crea puede poner como vendedor. Va vacío para un miembro,
 * porque la base solo deja asignar a otra persona a owner/admin.
 */
export const servicePrefillFromLead = (
  lead: Pick<CrmLeadView, 'name' | 'description' | 'partner_id' | 'currency' | 'responsible_partner_id'>,
  assignableSellerIds: readonly string[]
): ServiceLeadPrefill => {
  const seller = lead.responsible_partner_id
  return {
    name: lead.name?.trim() ?? '',
    description: lead.description?.trim() ?? '',
    partner_id: lead.partner_id ?? '',
    currency: lead.currency && SERVICE_CURRENCIES.includes(lead.currency) ? lead.currency : null,
    salesperson_partner_id: seller && assignableSellerIds.includes(seller) ? seller : null
  }
}

/** Aviso que el alta deja a la ficha cuando el servicio se guardó, pero no se pudo completar. */
export interface ServiceCreationNotice {
  contractId: string
  message: string
}

/** Clave del navegador para no volver a ofrecer el servicio al ganar un lead, por empresa. */
export const serviceOfferMutedKey = (companyId: string): string => `flowbit:crm-service-offer-muted:${companyId}`
