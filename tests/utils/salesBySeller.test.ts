import { describe, expect, it } from 'vitest'
import { groupCollectionsByOrder, ledgerSellerLabel } from '../../app/utils/salesBySeller'

const entry = (order: string, kind: 'collection' | 'reimbursement' | 'cogs', amount: number, at = '2026-11-10T12:00:00Z') => ({
  kind, order_id: order, order_name: `SO-${order}`, occurred_at: at, amount, amount_net: amount / 1.16
})

describe('groupCollectionsByOrder', () => {
  it('junta los cobros y reembolsos de cada orden, sin el costo', () => {
    const rows = groupCollectionsByOrder([
      entry('1', 'collection', 116),
      entry('1', 'reimbursement', -16, '2026-11-20T12:00:00Z'),
      entry('1', 'cogs', -40, '2026-11-25T12:00:00Z'),
      entry('2', 'collection', 250)
    ])
    expect(rows.map(r => [r.order_name, r.net_collected])).toEqual([['SO-2', 250], ['SO-1', 100]])
    expect(rows[1]?.last_at).toBe('2026-11-20T12:00:00Z')
  })

  it('no arrastra errores de centavos', () => {
    expect(groupCollectionsByOrder([entry('1', 'collection', 0.1), entry('1', 'collection', 0.2)])[0]?.net_collected).toBe(0.3)
  })
})

describe('ledgerSellerLabel', () => {
  const names = new Map([['ana', 'Ana']])

  it('pone el nombre, o que no hay vendedor', () => {
    expect(ledgerSellerLabel({ order_type: 'sale', salesperson_partner_id: 'ana' }, names)).toBe('Ana')
    expect(ledgerSellerLabel({ order_type: 'sale', salesperson_partner_id: null }, names)).toBe('Sin vendedor')
  })

  it('no nombra a quien no se puede ver y deja vacías las compras', () => {
    expect(ledgerSellerLabel({ order_type: 'sale', salesperson_partner_id: 'luis' }, names)).toBe('Otra persona')
    expect(ledgerSellerLabel({ order_type: 'purchase', salesperson_partner_id: null }, names)).toBe('')
  })
})
