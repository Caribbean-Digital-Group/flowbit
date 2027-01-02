import { describe, expect, it } from 'vitest'
import {
  countServicePeriods,
  currentServiceBaseRate,
  describeServiceContractEvent,
  hasServiceChargeDue,
  latestServiceChargeFailure,
  serviceChargeProgress,
  toServiceChargeRunResult,
  isServiceContractExpiring,
  isServiceLineValidOn,
  parseServiceBillingKey,
  serviceBillingLabel,
  serviceContractEventLabel,
  serviceContractPrefillFromLead,
  serviceContractTotals,
  serviceDaysToExpiry,
  serviceEndsOnPeriodBoundary,
  serviceExpiryLabel,
  serviceSummaryHasContent,
  toServiceContractSummary,
  emptyServiceContractSummary,
  servicePeriodEnd,
  servicePeriodIndexFrom,
  servicePeriodStart,
  toServiceContractRow,
  type ServiceLineAmounts
} from '../../app/utils/serviceContract'
import type { Tables } from '../../types/database.types'

const line = (over: Partial<ServiceLineAmounts> = {}): ServiceLineAmounts => ({
  quantity: 1,
  unit_price: 1000,
  tax_rate: 16,
  is_base_rate: false,
  active: true,
  valid_from: null,
  valid_to: null,
  ...over
})

// Los mismos casos que scripts/ci/check-service-contracts.sql comprueba contra las funciones SQL.
describe('servicePeriodStart', () => {
  it('corta el último día de los meses cortos y vuelve al día de inicio', () => {
    expect(servicePeriodStart('2027-01-31', 'monthly', 1, 1)).toBe('2027-02-28')
    expect(servicePeriodStart('2027-01-31', 'monthly', 1, 2)).toBe('2027-03-31')
  })

  it('respeta el intervalo', () => {
    expect(servicePeriodStart('2027-01-15', 'monthly', 3, 2)).toBe('2027-07-15')
    expect(servicePeriodStart('2027-01-04', 'weekly', 2, 3)).toBe('2027-02-15')
  })

  it('un contrato anual que inicia un 29 de febrero', () => {
    expect(servicePeriodStart('2028-02-29', 'yearly', 1, 1)).toBe('2029-02-28')
    expect(servicePeriodStart('2028-02-29', 'yearly', 1, 4)).toBe('2032-02-29')
  })

  it('cruza de año', () => {
    expect(servicePeriodStart('2027-11-15', 'monthly', 1, 3)).toBe('2028-02-15')
  })
})

describe('servicePeriodEnd', () => {
  it('termina el día anterior al siguiente corte', () => {
    expect(servicePeriodEnd('2027-01-15', 'monthly', 1, 0)).toBe('2027-02-14')
    expect(servicePeriodEnd('2027-01-31', 'monthly', 1, 0)).toBe('2027-02-27')
    expect(servicePeriodEnd('2027-01-04', 'weekly', 1, 0)).toBe('2027-01-10')
  })
})

describe('servicePeriodIndexFrom', () => {
  it('devuelve el primer periodo que inicia ese día o después', () => {
    expect(servicePeriodIndexFrom('2027-01-15', 'monthly', 1, '2027-01-15')).toBe(0)
    expect(servicePeriodIndexFrom('2027-01-15', 'monthly', 1, '2027-01-16')).toBe(1)
    expect(servicePeriodIndexFrom('2027-01-15', 'monthly', 1, '2029-06-15')).toBe(29)
    expect(servicePeriodIndexFrom('2027-01-04', 'weekly', 1, '2027-03-01')).toBe(8)
    expect(servicePeriodIndexFrom('2027-01-15', 'yearly', 1, '2030-01-16')).toBe(4)
  })

  it('una fecha anterior al inicio es el periodo 0', () => {
    expect(servicePeriodIndexFrom('2027-01-15', 'monthly', 1, '2026-01-01')).toBe(0)
  })
})

describe('countServicePeriods', () => {
  it('cuenta los cobros de un contrato de un año', () => {
    expect(countServicePeriods('2027-01-15', '2028-01-14', 'monthly', 1)).toBe(12)
    expect(countServicePeriods('2027-01-01', '2027-12-31', 'monthly', 3)).toBe(4)
    expect(countServicePeriods('2027-01-01', '2027-12-31', 'yearly', 1)).toBe(1)
  })

  it('el último periodo cuenta aunque el contrato termine antes de que acabe', () => {
    expect(countServicePeriods('2027-01-15', '2027-03-20', 'monthly', 1)).toBe(3)
  })

  it('sin fechas válidas no hay cobros', () => {
    expect(countServicePeriods('2027-02-01', '2027-01-01', 'monthly', 1)).toBe(0)
    expect(countServicePeriods('', '2027-01-01', 'monthly', 1)).toBe(0)
  })
})

describe('serviceEndsOnPeriodBoundary', () => {
  it('distingue un fin de contrato a mitad de periodo', () => {
    expect(serviceEndsOnPeriodBoundary('2027-01-15', '2028-01-14', 'monthly', 1)).toBe(true)
    expect(serviceEndsOnPeriodBoundary('2027-01-15', '2027-12-31', 'monthly', 1)).toBe(false)
    expect(serviceEndsOnPeriodBoundary('2027-01-31', '2027-02-27', 'monthly', 1)).toBe(true)
  })

  it('no avisa mientras faltan fechas', () => {
    expect(serviceEndsOnPeriodBoundary('2027-01-15', '', 'monthly', 1)).toBe(true)
  })
})

describe('periodicidad', () => {
  it('nombra las periodicidades conocidas y describe las demás', () => {
    expect(serviceBillingLabel('monthly', 1)).toBe('Mensual')
    expect(serviceBillingLabel('weekly', 2)).toBe('Quincenal')
    expect(serviceBillingLabel('monthly', 4)).toBe('Cada 4 meses')
    expect(serviceBillingLabel('yearly', 2)).toBe('Cada 2 años')
  })

  it('lee la llave del selector y cae en mensual si no la reconoce', () => {
    expect(parseServiceBillingKey('monthly:3')).toEqual({ period: 'monthly', interval: 3 })
    expect(parseServiceBillingKey('daily:1')).toEqual({ period: 'monthly', interval: 1 })
    expect(parseServiceBillingKey('weekly:0')).toEqual({ period: 'monthly', interval: 1 })
  })
})

describe('importes', () => {
  it('suma los conceptos vigentes con su impuesto', () => {
    const lines = [line({ is_base_rate: true }), line({ quantity: 2, unit_price: 200 }), line({ unit_price: 50, tax_rate: 0 })]
    expect(serviceContractTotals(lines, '2027-01-15')).toEqual({ untaxed: 1450, tax: 224, total: 1674 })
  })

  it('aplica cada tarifa en su vigencia', () => {
    const lines = [
      line({ is_base_rate: true, unit_price: 1000, valid_to: '2027-06-14' }),
      line({ is_base_rate: true, unit_price: 1200, valid_from: '2027-06-15' })
    ]
    expect(serviceContractTotals(lines, '2027-05-15').untaxed).toBe(1000)
    expect(serviceContractTotals(lines, '2027-06-15').untaxed).toBe(1200)
    expect(currentServiceBaseRate(lines)?.unit_price).toBe(1200)
  })

  it('ignora los conceptos archivados', () => {
    expect(isServiceLineValidOn(line({ active: false }), '2027-01-15')).toBe(false)
    expect(serviceContractTotals([line({ active: false })], '2027-01-15').total).toBe(0)
    expect(currentServiceBaseRate([line({ is_base_rate: true, active: false })])).toBeNull()
  })
})

describe('vencimiento', () => {
  it('cuenta los días que faltan', () => {
    expect(serviceDaysToExpiry('2027-01-31', '2027-01-01')).toBe(30)
    expect(serviceDaysToExpiry('2027-01-01', '2027-01-02')).toBe(-1)
  })

  it('avisa solo de servicios activos o pausados dentro del plazo', () => {
    const contract = { status: 'active' as const, end_date: '2027-01-31', expiry_notice_days: 30 }
    expect(isServiceContractExpiring(contract, '2027-01-01')).toBe(true)
    expect(isServiceContractExpiring(contract, '2026-12-31')).toBe(false)
    expect(isServiceContractExpiring(contract, '2027-02-01')).toBe(false)
    expect(isServiceContractExpiring({ ...contract, status: 'cancelled' }, '2027-01-15')).toBe(false)
  })
})

describe('filas', () => {
  it('deja como borrador un estado desconocido y como mensual una periodicidad desconocida', () => {
    const raw = { status: 'archived', billing_period: 'daily' } as Tables<'service_contract'>
    const row = toServiceContractRow(raw)
    expect(row.status).toBe('draft')
    expect(row.billing_period).toBe('monthly')
  })

  it('conserva un evento sin etiqueta', () => {
    expect(serviceContractEventLabel('rate_changed')).toBe('Cambio de tarifa')
    expect(serviceContractEventLabel('otro')).toBe('otro')
  })
})

describe('describeServiceContractEvent', () => {
  it('explica un cambio de tarifa con su vigencia', () => {
    const detail = describeServiceContractEvent('rate_changed', { old_unit_price: 1000, new_unit_price: 1200, effective_date: '2027-06-15' })
    expect(detail).toContain('$1,000.00')
    expect(detail).toContain('$1,200.00')
    expect(detail).toContain('15 jun 2027')
  })

  it('explica renovación, cancelación y cargos extra', () => {
    expect(describeServiceContractEvent('renewed', { old_end_date: '2027-12-14', new_end_date: '2028-12-14' }))
      .toBe('La fecha de fin pasó del 14 dic 2027 al 14 dic 2028')
    expect(describeServiceContractEvent('cancelled', { reason: 'Cerró su oficina' })).toBe('Motivo: Cerró su oficina')
    expect(describeServiceContractEvent('line_changed', { description: 'Soporte', active: false })).toBe('Se quitó «Soporte»')
    expect(describeServiceContractEvent('line_added', { description: 'Soporte', unit_price: 200 })).toBe('Soporte · $200.00')
  })

  it('no inventa detalle cuando faltan datos', () => {
    expect(describeServiceContractEvent('rate_changed', null)).toBe('')
    expect(describeServiceContractEvent('paused', { anything: 1 })).toBe('')
    expect(describeServiceContractEvent('renewed', [])).toBe('')
  })
})

describe('cargos por periodo', () => {
  const contract = { status: 'active' as const, next_charge_date: '2027-02-15', end_date: '2027-12-14' }

  it('ofrece generar cuando el corte ya llegó', () => {
    expect(hasServiceChargeDue(contract, '2027-02-15')).toBe(true)
    expect(hasServiceChargeDue(contract, '2027-03-01')).toBe(true)
    expect(hasServiceChargeDue(contract, '2027-02-14')).toBe(false)
  })

  it('no ofrece generar si está pausado, sin corte o fuera de vigencia', () => {
    expect(hasServiceChargeDue({ ...contract, status: 'paused' }, '2027-03-01')).toBe(false)
    expect(hasServiceChargeDue({ ...contract, next_charge_date: null }, '2027-03-01')).toBe(false)
    expect(hasServiceChargeDue({ ...contract, next_charge_date: '2027-12-15' }, '2028-01-01')).toBe(false)
  })

  it('dice en qué va el cobro de un periodo', () => {
    const order = { order_state: 'draft', payment_status: 'unpaid', is_paid: false }
    expect(serviceChargeProgress('generated', order).label).toBe('Por revisar')
    expect(serviceChargeProgress('generated', { ...order, order_state: 'posted' }).label).toBe('Por cobrar')
    expect(serviceChargeProgress('generated', { ...order, order_state: 'posted', payment_status: 'partial' }).label).toBe('Pago parcial')
    expect(serviceChargeProgress('generated', { ...order, order_state: 'posted', payment_status: 'overdue' }).label).toBe('Vencido')
    expect(serviceChargeProgress('generated', { order_state: 'posted', payment_status: 'paid', is_paid: true })).toEqual({ label: 'Pagado', variant: 'success' })
  })

  it('un cargo cancelado, sin orden o con la orden cancelada se muestra cancelado', () => {
    expect(serviceChargeProgress('cancelled', null).label).toBe('Cancelado')
    expect(serviceChargeProgress('generated', null).label).toBe('Cancelado')
    expect(serviceChargeProgress('generated', { order_state: 'cancel', payment_status: 'unpaid', is_paid: false }).label).toBe('Cancelado')
  })

  it('lee el resultado de «Generar ahora» sin confiar en su forma', () => {
    expect(toServiceChargeRunResult({ generated: 2, order_ids: ['a', 'b'], next_charge_date: '2027-03-15' })).toEqual({ generated: 2, orderIds: ['a', 'b'] })
    expect(toServiceChargeRunResult({ order_ids: ['a', 7] })).toEqual({ generated: 1, orderIds: ['a'] })
    expect(toServiceChargeRunResult(null)).toEqual({ generated: 0, orderIds: [] })
  })

  it('avisa del fallo solo si es lo último que pasó con los cargos', () => {
    const failed = { event_type: 'charge_failed', details: { error: 'El servicio no tiene conceptos vigentes' } }
    const generated = { event_type: 'charge_generated', details: {} }
    const paused = { event_type: 'paused', details: {} }
    expect(latestServiceChargeFailure([paused, failed, generated])).toBe('El servicio no tiene conceptos vigentes')
    expect(latestServiceChargeFailure([generated, failed])).toBeNull()
    expect(latestServiceChargeFailure([paused])).toBeNull()
    expect(latestServiceChargeFailure([{ event_type: 'charge_failed', details: null }])).toBe('No se pudo generar el cargo.')
  })

  it('describe en el historial los cargos generados, cancelados y fallidos', () => {
    const generated = describeServiceContractEvent('charge_generated', {
      order_name: 'SO-000051', period_start: '2027-01-15', period_end: '2027-02-14', amount_untaxed: 1400
    })
    expect(generated).toBe('Orden SO-000051 · periodo del 15 ene 2027 al 14 feb 2027 · $1,400.00 sin impuestos')
    expect(describeServiceContractEvent('charge_generated', { order_name: 'SO-000052', regenerated: true })).toBe('Orden nueva SO-000052')
    expect(describeServiceContractEvent('charge_cancelled', { order_name: 'SO-000051', period_start: '2027-01-15' }))
      .toBe('La orden SO-000051 se canceló · periodo que inicia el 15 ene 2027')
    expect(describeServiceContractEvent('charge_cancelled', { order_name: 'SO-000051', order_deleted: true })).toBe('La orden SO-000051 se borró')
    expect(describeServiceContractEvent('charge_failed', { error: 'Sin conceptos vigentes' })).toBe('Sin conceptos vigentes')
    expect(describeServiceContractEvent('ended', { end_date: '2027-12-14' })).toBe('La vigencia terminó el 14 dic 2027')
  })
})

describe('del lead al servicio', () => {
  const lead = { name: '  Internet para la oficina ', partner_id: 'cliente', responsible_partner_id: 'ana', description: ' Fibra 200 Mb ' }

  it('hereda nombre, cliente y descripción', () => {
    expect(serviceContractPrefillFromLead(lead, { canAssignSalesperson: true, teamPartnerIds: ['ana', 'luis'] })).toEqual({
      name: 'Internet para la oficina',
      partner_id: 'cliente',
      salesperson_partner_id: 'ana',
      description: 'Fibra 200 Mb'
    })
  })

  it('un miembro no hereda al responsable: el servicio queda a su nombre', () => {
    expect(serviceContractPrefillFromLead(lead, { canAssignSalesperson: false, teamPartnerIds: ['ana'] }).salesperson_partner_id).toBe('')
  })

  it('no propone a un responsable que ya no está en el equipo', () => {
    expect(serviceContractPrefillFromLead(lead, { canAssignSalesperson: true, teamPartnerIds: ['luis'] }).salesperson_partner_id).toBe('')
  })

  it('un lead sin contacto ni responsable deja los campos vacíos', () => {
    expect(serviceContractPrefillFromLead(
      { name: null, partner_id: null, responsible_partner_id: null, description: null },
      { canAssignSalesperson: true, teamPartnerIds: [] }
    )).toEqual({ name: '', partner_id: '', salesperson_partner_id: '', description: '' })
  })
})

describe('resumen de servicios', () => {
  const raw = {
    active_count: 2,
    recurring: [{ currency: 'MXN', amount: '7066.67', contracts: 2 }, { currency: '', amount: 5 }],
    expiring_count: 7,
    expiring: [
      { id: 'c1', contract_number: 'CT-000001', name: 'Soporte', end_date: '2027-01-20', status: 'active', partner_name: 'Cliente Uno' },
      { contract_number: 'sin id' }
    ],
    pending_count: 1,
    pending: [
      { id: 'ch1', order_id: 'o1', order_name: 'SO-0009', amount_total: 1624, currency: 'MXN', contract_id: 'c1',
        contract_number: 'CT-000001', contract_name: 'Soporte', partner_name: null, period_start: '2027-01-01', period_end: '2027-01-07' },
      { id: 'ch2', order_id: null, contract_id: 'c1' },
      'basura'
    ]
  }

  it('normaliza la respuesta del RPC y descarta elementos incompletos', () => {
    const summary = toServiceContractSummary(raw)
    expect(summary.activeCount).toBe(2)
    expect(summary.recurring).toEqual([{ currency: 'MXN', amount: 7066.67, contracts: 2 }])
    expect(summary.expiringCount).toBe(7)
    expect(summary.expiring).toHaveLength(1)
    expect(summary.expiring[0]).toMatchObject({ id: 'c1', partner_name: 'Cliente Uno', end_date: '2027-01-20' })
    expect(summary.pendingCount).toBe(1)
    expect(summary.pending).toHaveLength(1)
    expect(summary.pending[0]).toMatchObject({ order_id: 'o1', amount_total: 1624, partner_name: null })
  })

  it('el contador nunca es menor que la lista', () => {
    const summary = toServiceContractSummary({ pending_count: 0, pending: raw.pending })
    expect(summary.pendingCount).toBe(1)
  })

  it('una respuesta inesperada da un resumen vacío', () => {
    for (const value of [null, undefined, [], 'x', 3, { active_count: 'abc', recurring: 'no' }]) {
      expect(toServiceContractSummary(value)).toEqual(emptyServiceContractSummary())
    }
  })

  it('hay contenido con servicios activos o con algo pendiente', () => {
    expect(serviceSummaryHasContent(emptyServiceContractSummary())).toBe(false)
    expect(serviceSummaryHasContent({ ...emptyServiceContractSummary(), activeCount: 1 })).toBe(true)
    expect(serviceSummaryHasContent({ ...emptyServiceContractSummary(), pendingCount: 2 })).toBe(true)
    expect(serviceSummaryHasContent({ ...emptyServiceContractSummary(), expiringCount: 1 })).toBe(true)
  })

  it('dice cuándo vence en palabras', () => {
    expect(serviceExpiryLabel('2027-01-10', '2027-01-10')).toBe('Vence hoy')
    expect(serviceExpiryLabel('2027-01-11', '2027-01-10')).toBe('Vence mañana')
    expect(serviceExpiryLabel('2027-02-09', '2027-01-10')).toBe('Vence en 30 días')
    expect(serviceExpiryLabel('2027-01-09', '2027-01-10')).toBe('Ya venció')
  })
})
