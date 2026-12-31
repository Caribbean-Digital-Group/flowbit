import { describe, expect, it } from 'vitest'
import { leadContactDraft } from '../../app/utils/crmLeadContact'
import { buildMatchIndex, findSimilarPartners } from '../../app/utils/partnerDuplicates'

const lead = (fields: object = {}) => ({ contact_name: '', contact_company: '', contact_email: '', contact_phone: '', ...fields })

describe('leadContactDraft', () => {
  it('da de alta a la persona con el correo y el teléfono del lead', () => {
    expect(leadContactDraft(lead({ contact_name: ' Ana Ruiz ', contact_company: 'Taller Ruiz', contact_email: 'ana@ruiz.test ', contact_phone: '5512345678' })))
      .toEqual({ name: 'Ana Ruiz', display_name: 'Ana Ruiz', company_type: 'person', email: 'ana@ruiz.test', phone: '5512345678' })
  })

  it('usa la empresa cuando no hay persona, y nada cuando no hay nombre', () => {
    expect(leadContactDraft(lead({ contact_company: 'Taller Ruiz' })))
      .toEqual({ name: 'Taller Ruiz', display_name: null, company_type: 'company', email: null, phone: null })
    expect(leadContactDraft(lead({ contact_name: '  ', contact_email: 'ana@ruiz.test' }))).toBeNull()
  })

  it('encuentra a quien ya existe por su correo, aunque el nombre sea otro', () => {
    const existing = { id: 'p-1', name: 'A. Ruiz', display_name: null, email: 'ANA@ruiz.test', phone: null, mobile: null, vat: null, company_type: 'person' as const }
    const draft = leadContactDraft(lead({ contact_name: 'Ana Ruiz', contact_email: 'ana@ruiz.test' }))
    expect(findSimilarPartners(buildMatchIndex([existing]), draft!).map(m => m.reasons)).toEqual([['email']])
  })
})
