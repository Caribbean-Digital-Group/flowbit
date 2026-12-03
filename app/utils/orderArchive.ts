/**
 * Reglas para archivar órdenes de venta y compra (TRY-87).
 *
 * Espejo en el cliente de `public.order_archive_blocker` (migración
 * 20261202120000_archive_orders). La base tiene la última palabra: además
 * revisa que no haya movimientos de inventario abiertos, algo que el listado
 * no conoce. Aquí solo se evita ofrecer una acción que va a fallar.
 *
 * Solo se archivan órdenes cerradas: borrador, cancelada, o confirmada ya
 * entregada (o sin entrega física) y pagada o condonada. Así una orden
 * archivada nunca deja saldo por cobrar ni inventario reservado.
 */

export interface OrderArchiveCandidate {
  active?: boolean | null
  order_state: string | null
  delivery_status?: string | null
  payment_status?: string | null
  amount_total?: number | null
  amount_paid?: number | null
  amount_refunded?: number | null
}

const SETTLED_PAYMENT_STATUSES = new Set(['paid', 'condoned'])
const CLOSED_DELIVERY_STATUSES = new Set(['delivered', 'no_delivery'])

/** Motivo por el que la orden no se puede archivar, o `null` si se puede. */
export function orderArchiveBlocker(order: OrderArchiveCandidate): string | null {
  if (order.active === false) return 'La orden ya está archivada.'

  if (order.order_state === 'posted') {
    if (!CLOSED_DELIVERY_STATUSES.has(order.delivery_status ?? 'pending')) {
      return 'Tiene entregas pendientes. Complétalas o cancela la orden antes de archivarla.'
    }

    const balance = Number(order.amount_total ?? 0)
      - Number(order.amount_refunded ?? 0)
      - Number(order.amount_paid ?? 0)
    if (!SETTLED_PAYMENT_STATUSES.has(order.payment_status ?? 'unpaid') && balance > 0.005) {
      return 'Tiene saldo pendiente. Registra el pago o condónalo antes de archivarla.'
    }
  }

  return null
}

export function canArchiveOrder(order: OrderArchiveCandidate): boolean {
  return orderArchiveBlocker(order) === null
}

/** Separa una selección en las órdenes que se pueden archivar y las que no. */
export function partitionArchivable<T extends OrderArchiveCandidate>(
  orders: T[]
): { archivable: T[]; blocked: T[] } {
  const archivable: T[] = []
  const blocked: T[] = []
  for (const order of orders) {
    if (canArchiveOrder(order)) archivable.push(order)
    else blocked.push(order)
  }
  return { archivable, blocked }
}

/**
 * Mensaje en español a partir del error de la base. Postgres antepone
 * «No se puede archivar SO-000001: …»; se conserva tal cual porque ya es
 * legible. Los errores técnicos se reemplazan por uno genérico.
 */
export function archiveErrorMessage(raw: string | null | undefined, fallback: string): string {
  const message = (raw ?? '').trim()
  if (!message) return fallback
  if (/^(No se puede|Solo el owner|La orden)/.test(message)) return message
  return fallback
}
