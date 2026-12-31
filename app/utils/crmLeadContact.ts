/** Datos de contacto que se capturan en un lead. */
export interface LeadContactFields {
  contact_name: string
  contact_company: string
  contact_email: string
  contact_phone: string
}

/**
 * Contacto que se daría de alta desde un lead (TRY-156): la persona o, si no se capturó, su empresa.
 * Hereda el correo y el teléfono. `null` si el lead aún no tiene nombre.
 */
export const leadContactDraft = (lead: LeadContactFields) => {
  const person = lead.contact_name.trim()
  const name = person || lead.contact_company.trim()
  if (!name) return null
  return {
    name,
    display_name: person || null,
    company_type: person ? 'person' as const : 'company' as const,
    email: lead.contact_email.trim() || null,
    phone: lead.contact_phone.trim() || null
  }
}
