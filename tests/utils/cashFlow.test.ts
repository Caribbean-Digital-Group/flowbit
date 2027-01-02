import { describe, expect, it } from 'vitest'
import {
  shiftDateKey,
  buildCashFlowForecast,
  expenseToCashFlowItem,
  openOrderBalance,
  orderToCashFlowItem,
  parseStartingBalance,
  isServiceForecastable,
  payrollToCashFlowItem,
  serviceDraftToCashFlowItem,
  serviceToCashFlowItems,
  weekStart,
  type CashFlowItem,
  type CashFlowOrderSource,
  type CashFlowServiceSource
} from '../../app/utils/cashFlow'

const order = (overrides: Partial<CashFlowOrderSource> = {}): CashFlowOrderSource => ({
  id: 'o1',
  name: 'SO-0001',
  order_type: 'sale',
  amount_total: 1000,
  amount_paid: 0,
  amount_refunded: 0,
  currency: 'MXN',
  exchange_rate: null,
  payment_due_date: '2026-12-24',
  confirmation_date: '2026-12-01T15:00:00Z',
  order_date: '2026-12-01',
  payment_status: 'unpaid',
  partner_name: 'Cliente Uno',
  ...overrides
})

const item = (overrides: Partial<CashFlowItem>): CashFlowItem => ({
  id: 'x',
  kind: 'receivable',
  label: 'X',
  counterparty: null,
  date: '2026-12-18',
  amount: 100,
  href: '/admin/orders/x',
  ...overrides
})

describe('weekStart / shiftDateKey', () => {
  it('returns the Monday of the week', () => {
    expect(weekStart('2026-12-18')).toBe('2026-12-14') // viernes → lunes
    expect(weekStart('2026-12-14')).toBe('2026-12-14') // lunes
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // domingo
    expect(weekStart('2027-01-01')).toBe('2026-12-28') // cruza de año
  })

  it('adds days across months and years', () => {
    expect(shiftDateKey('2026-12-28', 6)).toBe('2027-01-03')
    expect(shiftDateKey('2024-02-28', 1)).toBe('2024-02-29')
  })
})

describe('order mapping', () => {
  it('uses total − refunded − paid as the open balance', () => {
    expect(openOrderBalance(order({ amount_paid: 300, amount_refunded: 100 }), 'MXN')).toBe(600)
    expect(openOrderBalance(order({ amount_paid: 1000 }), 'MXN')).toBe(0)
  })

  it('converts foreign currency with the exchange rate', () => {
    expect(openOrderBalance(order({ currency: 'USD', exchange_rate: 17.5, amount_total: 100 }), 'MXN')).toBe(1750)
  })

  it('maps sales to receivables and purchases to payables on the due date', () => {
    expect(orderToCashFlowItem(order(), 'MXN')).toMatchObject({ kind: 'receivable', date: '2026-12-24', amount: 1000, counterparty: 'Cliente Uno', href: '/admin/orders/o1' })
    expect(orderToCashFlowItem(order({ order_type: 'purchase', payment_due_date: null }), 'MXN')).toMatchObject({ kind: 'payable', date: '2026-12-01' })
  })

  it('skips paid, condoned or settled orders', () => {
    expect(orderToCashFlowItem(order({ payment_status: 'paid' }), 'MXN')).toBeNull()
    expect(orderToCashFlowItem(order({ payment_status: 'condoned' }), 'MXN')).toBeNull()
    expect(orderToCashFlowItem(order({ amount_paid: 1000 }), 'MXN')).toBeNull()
  })
})

describe('expense and payroll mapping', () => {
  it('counts approved expenses with tax and ignores other statuses', () => {
    const base = { id: 'e1', description: 'Renta', expense_date: '2026-12-20', amount: 1000, tax_amount: 160, partner_name: null }
    expect(expenseToCashFlowItem({ ...base, status: 'approved' })).toMatchObject({ kind: 'expense', amount: 1160, date: '2026-12-20', href: '/admin/expenses/e1' })
    for (const status of ['draft', 'paid', 'cancelled']) {
      expect(expenseToCashFlowItem({ ...base, status })).toBeNull()
    }
  })

  it('counts calculated or approved payroll by net, on the payment date or period end', () => {
    const base = { id: 'p1', name: 'Quincena 24', payment_date: null, end_date: '2026-12-31', total_net: 45000.4 }
    expect(payrollToCashFlowItem({ ...base, status: 'approved' })).toMatchObject({ kind: 'payroll', date: '2026-12-31', amount: 45000.4 })
    expect(payrollToCashFlowItem({ ...base, status: 'calculated', payment_date: '2026-12-30' })?.date).toBe('2026-12-30')
    expect(payrollToCashFlowItem({ ...base, status: 'paid' })).toBeNull()
    expect(payrollToCashFlowItem({ ...base, status: 'draft' })).toBeNull()
  })
})

describe('buildCashFlowForecast', () => {
  it('builds Monday-based weeks starting at the current week', () => {
    const f = buildCashFlowForecast({ today: '2026-12-18', startingBalance: 0, items: [], weeks: 3 })
    expect(f.weeks.map(w => [w.start, w.end])).toEqual([
      ['2026-12-14', '2026-12-20'],
      ['2026-12-21', '2026-12-27'],
      ['2026-12-28', '2027-01-03']
    ])
  })

  it('accumulates the balance and flags the first negative week', () => {
    const f = buildCashFlowForecast({
      today: '2026-12-18',
      startingBalance: 1000,
      weeks: 3,
      items: [
        item({ id: 'a', kind: 'receivable', date: '2026-12-19', amount: 500 }),
        item({ id: 'b', kind: 'payable', date: '2026-12-22', amount: 2000 }),
        item({ id: 'c', kind: 'expense', date: '2026-12-29', amount: 100 }),
        item({ id: 'd', kind: 'receivable', date: '2026-12-30', amount: 1000 })
      ]
    })
    expect(f.weeks.map(w => [w.opening, w.inflows, w.outflows, w.closing])).toEqual([
      [1000, 500, 0, 1500],
      [1500, 0, 2000, -500],
      [-500, 1000, 100, 400]
    ])
    expect(f.firstNegativeWeek).toBe('2026-12-21')
    expect(f.lowestClosing).toBe(-500)
    expect(f.totals).toEqual({ inflows: 1500, outflows: 2100, estimated: 0, net: -600, closing: 400 })
  })

  it('keeps overdue items out of the weeks and summarizes items past the horizon', () => {
    const f = buildCashFlowForecast({
      today: '2026-12-18',
      startingBalance: 0,
      weeks: 1,
      items: [
        item({ id: 'old', kind: 'receivable', date: '2026-12-15', amount: 300 }),
        item({ id: 'oldpay', kind: 'payable', date: '2026-11-01', amount: 50 }),
        item({ id: 'today', kind: 'receivable', date: '2026-12-18', amount: 10 }),
        item({ id: 'far', kind: 'payroll', date: '2027-02-15', amount: 999 })
      ]
    })
    expect(f.overdue.inflows).toBe(300)
    expect(f.overdue.outflows).toBe(50)
    expect(f.weeks[0]?.items.map(i => i.id)).toEqual(['today'])
    expect(f.later.outflows).toBe(999)
    expect(f.totals.closing).toBe(10)
    expect(f.firstNegativeWeek).toBeNull()
  })

  it('ignores zero amounts and clamps the number of weeks', () => {
    const f = buildCashFlowForecast({ today: '2026-12-18', startingBalance: 0, items: [item({ amount: 0 })], weeks: 500 })
    expect(f.weeks).toHaveLength(52)
    expect(f.weeks[0]?.items).toHaveLength(0)
  })
})

describe('parseStartingBalance', () => {
  it('parses what the user types', () => {
    expect(parseStartingBalance('12,500.50')).toBe(12500.5)
    expect(parseStartingBalance('$ 3000')).toBe(3000)
    expect(parseStartingBalance('-300')).toBe(-300)
    expect(parseStartingBalance('')).toBe(0)
    expect(parseStartingBalance('abc')).toBe(0)
    expect(parseStartingBalance(42.129)).toBe(42.13)
  })
})

describe('service charges (TRY-174)', () => {
  const line = { quantity: 1, unit_price: 1000, tax_rate: 16, is_base_rate: true, active: true, valid_from: null, valid_to: null }
  const service = (overrides: Partial<CashFlowServiceSource> = {}): CashFlowServiceSource => ({
    id: 's1',
    contract_number: 'CT-000001',
    name: 'Mantenimiento',
    status: 'active',
    start_date: '2026-10-31',
    end_date: '2027-03-30',
    billing_period: 'monthly',
    billing_interval: 1,
    next_charge_date: '2026-12-31',
    payment_term_days: 10,
    currency: 'MXN',
    partner_name: 'Cliente Uno',
    lines: [line],
    charged_periods: ['2026-10-31', '2026-11-30'],
    ...overrides
  })
  const dates = (source: CashFlowServiceSource, until = '2027-12-31') => serviceToCashFlowItems(source, until).map(i => i.date)

  it('projects each period on the date its order would be due, within the contract term', () => {
    // Cortes: 31 dic, 31 ene y 28 feb. El del 31 mar queda fuera de la vigencia.
    expect(dates(service())).toEqual(['2027-01-10', '2027-02-10', '2027-03-10'])
    expect(serviceToCashFlowItems(service(), '2027-12-31')[0]).toMatchObject({
      kind: 'service', amount: 1160, counterparty: 'Cliente Uno', href: '/admin/services/s1'
    })
  })

  it('stops at the requested date', () => {
    expect(dates(service({ end_date: '2040-01-01' }), '2027-02-10')).toEqual(['2027-01-10', '2027-02-10'])
  })

  it('skips periods that already have a charge', () => {
    expect(dates(service({ charged_periods: ['2027-01-31'] }))).toEqual(['2027-01-10', '2027-03-10'])
  })

  it('ignores services that are not active or have nothing left to charge', () => {
    for (const status of ['draft', 'paused', 'ended', 'cancelled']) expect(dates(service({ status }))).toEqual([])
    expect(dates(service({ next_charge_date: null }))).toEqual([])
    expect(dates(service({ lines: [] }))).toEqual([])
  })

  it('uses the rate valid at the start of each period', () => {
    const lines = [{ ...line, valid_to: '2027-01-30' }, { ...line, unit_price: 2000, valid_from: '2027-01-31' }]
    expect(serviceToCashFlowItems(service({ lines }), '2027-12-31').map(i => i.amount)).toEqual([1160, 2320, 2320])
  })

  it('cannot forecast a contract in another currency', () => {
    expect(isServiceForecastable({ currency: 'usd' }, 'MXN')).toBe(false)
    expect(isServiceForecastable({ currency: 'mxn' }, 'MXN')).toBe(true)
  })

  it('turns a draft order into an estimate that links to the order', () => {
    expect(serviceDraftToCashFlowItem(order(), 'MXN')).toMatchObject({ kind: 'service', amount: 1000, href: '/admin/orders/o1' })
    expect(serviceDraftToCashFlowItem(order({ order_type: 'purchase' }), 'MXN')).toBeNull()
  })

  const input = {
    today: '2026-12-18',
    startingBalance: 0,
    weeks: 2,
    items: [
      item({ id: 'pay', kind: 'payable', amount: 80 }),
      item({ id: 'late', kind: 'service', date: '2026-12-17', amount: 40 }),
      item({ id: 'now', kind: 'service', amount: 100 }),
      item({ id: 'far', kind: 'service', date: '2027-06-01', amount: 999 })
    ]
  }

  it('keeps estimates out of inflows, overdue and later', () => {
    const f = buildCashFlowForecast(input)
    expect(f.weeks[0]).toMatchObject({ inflows: 0, estimated: 100, outflows: 80, net: 20, closing: 20 })
    expect(f.unconfirmed).toMatchObject({ amount: 40, items: [{ id: 'late' }] })
    expect(f.overdue.items).toEqual([])
    expect(f.later.items).toEqual([])
    expect(f.totals).toMatchObject({ inflows: 0, estimated: 100, net: 20, closing: 20 })
    expect(f.firstNegativeWeek).toBeNull()
  })

  it('shows estimates without adding them to the balance when asked', () => {
    const f = buildCashFlowForecast({ ...input, includeEstimates: false })
    expect(f.weeks[0]).toMatchObject({ estimated: 100, net: -80, closing: -80 })
    expect(f.totals).toMatchObject({ estimated: 100, net: -80, closing: -80 })
    expect(f.firstNegativeWeek).toBe('2026-12-14')
  })
})
