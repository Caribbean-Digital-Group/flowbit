import type { Ref } from 'vue'

/** Lead que se acaba de ganar y al que se le puede crear un servicio. */
export interface ServiceOfferLead {
  id: string
  name: string
}

/**
 * Ofrecimiento «¿Crear el servicio de este cliente?» al ganar un lead (TRY-171). Lo comparten la ficha del
 * lead y el tablero; cada navegador puede dejar de preguntar por empresa.
 */
export const useServiceOffer = (companyId: Ref<string | null>) => {
  const offeredLead = ref<ServiceOfferLead | null>(null)

  const isMuted = (): boolean => {
    if (!companyId.value) return true
    try { return localStorage.getItem(serviceOfferMutedKey(companyId.value)) === '1' } catch { return false }
  }

  /** `true` si se mostró el ofrecimiento. */
  const offerService = (lead: ServiceOfferLead): boolean => {
    if (isMuted()) return false
    offeredLead.value = lead
    return true
  }

  const closeOffer = (options: { mute: boolean }): void => {
    offeredLead.value = null
    if (!options.mute || !companyId.value) return
    try { localStorage.setItem(serviceOfferMutedKey(companyId.value), '1') } catch { /* almacenamiento no disponible */ }
  }

  watch(companyId, () => { offeredLead.value = null })

  return { offeredLead, offerService, closeOffer }
}
