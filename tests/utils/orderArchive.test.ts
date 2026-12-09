import { describe, expect, it } from 'vitest'
import {
  archiveErrorMessage,
  canArchiveOrder,
  orderArchiveBlocker,
  partitionArchivable
} from '../../app/utils/orderArchive'

const posted = {
  order_state: 'posted',
  delivery_status: 'delivered',
  payment_status: 'paid',
  amount_total: 116,
  amount_paid: 116,
  amount_refunded: 0
}

describe('orderArchiveBlocker', () => {
  it('permite archivar borradores y canceladas', () => {
    expect(orderArchiveBlocker({ order_state: 'draft' })).toBeNull()
    expect(orderArchiveBlocker({ order_state: 'cancel' })).toBeNull()
  })

  it('permite archivar una confirmada entregada y pagada', () => {
    expect(orderArchiveBlocker(posted)).toBeNull()
  })

  it('acepta órdenes sin entrega física y condonadas', () => {
    expect(orderArchiveBlocker({ ...posted, delivery_status: 'no_delivery' })).toBeNull()
    expect(orderArchiveBlocker({ ...posted, payment_status: 'condoned', amount_paid: 50 })).toBeNull()
  })

  it('bloquea entregas pendientes o parciales', () => {
    expect(orderArchiveBlocker({ ...posted, delivery_status: 'pending' })).toMatch(/entregas pendientes/)
    expect(orderArchiveBlocker({ ...posted, delivery_status: 'partial' })).toMatch(/entregas pendientes/)
    expect(orderArchiveBlocker({ ...posted, delivery_status: null })).toMatch(/entregas pendientes/)
  })

  it('bloquea saldo pendiente', () => {
    expect(orderArchiveBlocker({ ...posted, payment_status: 'partial', amount_paid: 50 })).toMatch(/saldo pendiente/)
    expect(orderArchiveBlocker({ ...posted, payment_status: 'overdue', amount_paid: 0 })).toMatch(/saldo pendiente/)
  })

  it('considera las devoluciones al calcular el saldo', () => {
    expect(orderArchiveBlocker({
      ...posted, payment_status: 'unpaid', amount_paid: 0, amount_refunded: 116
    })).toBeNull()
  })

  it('rechaza una orden ya archivada', () => {
    expect(orderArchiveBlocker({ order_state: 'draft', active: false })).toMatch(/ya está archivada/)
    expect(canArchiveOrder({ order_state: 'draft', active: false })).toBe(false)
  })
})

describe('partitionArchivable', () => {
  it('separa archivables y bloqueadas conservando el orden', () => {
    const rows = [
      { id: 'a', order_state: 'draft' },
      { id: 'b', ...posted, delivery_status: 'pending' },
      { id: 'c', order_state: 'cancel' }
    ]
    const { archivable, blocked } = partitionArchivable(rows)
    expect(archivable.map(r => r.id)).toEqual(['a', 'c'])
    expect(blocked.map(r => r.id)).toEqual(['b'])
  })
})

describe('archiveErrorMessage', () => {
  it('conserva los mensajes de negocio de la base', () => {
    const msg = 'No se puede archivar SO-000002: Tiene saldo pendiente.'
    expect(archiveErrorMessage(msg, 'x')).toBe(msg)
    expect(archiveErrorMessage('Solo el owner o un admin pueden archivar órdenes.', 'x')).toMatch(/^Solo el owner/)
  })

  it('oculta errores técnicos', () => {
    expect(archiveErrorMessage('permission denied for table order', 'No se pudo archivar.')).toBe('No se pudo archivar.')
    expect(archiveErrorMessage(null, 'No se pudo archivar.')).toBe('No se pudo archivar.')
  })
})
