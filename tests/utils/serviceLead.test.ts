import { describe, expect, it } from 'vitest'
import { serviceOfferMutedKey, servicePrefillFromLead } from '../../app/utils/serviceLead'

const lead = {
  name: ' Internet oficina matriz ',
  description: 'Fibra de 200 Mb',
  partner_id: 'cliente',
  currency: 'USD',
  responsible_partner_id: 'ana'
}

describe('servicePrefillFromLead', () => {
  it('pasa nombre, descripción, cliente, moneda y vendedor', () => {
    expect(servicePrefillFromLead(lead, ['ana', 'luis'])).toEqual({
      name: 'Internet oficina matriz',
      description: 'Fibra de 200 Mb',
      partner_id: 'cliente',
      currency: 'USD',
      salesperson_partner_id: 'ana'
    })
  })

  it('no propone un vendedor que quien crea no puede asignar', () => {
    expect(servicePrefillFromLead(lead, []).salesperson_partner_id).toBeNull()
    expect(servicePrefillFromLead(lead, ['luis']).salesperson_partner_id).toBeNull()
  })

  it('un lead sin contacto deja el cliente vacío', () => {
    expect(servicePrefillFromLead({ ...lead, partner_id: null }, []).partner_id).toBe('')
  })

  it('conserva la moneda propuesta si la del lead falta o no se ofrece', () => {
    expect(servicePrefillFromLead({ ...lead, currency: null }, []).currency).toBeNull()
    expect(servicePrefillFromLead({ ...lead, currency: 'GBP' }, []).currency).toBeNull()
  })
})

it('dejar de preguntar es por empresa', () => {
  expect(serviceOfferMutedKey('a')).not.toBe(serviceOfferMutedKey('b'))
})
