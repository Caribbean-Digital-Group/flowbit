import { test, expect } from './fixtures'

/** Servicios en el flujo de efectivo (TRY-174) contra un Supabase simulado. El cálculo se prueba en tests/utils/cashFlow.test.ts. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const CONTRACT_ID = '00000000-0000-4000-8000-0000000000d1'
const USD_CONTRACT_ID = '00000000-0000-4000-8000-0000000000d2'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

// Relativo a hoy: el resultado no depende del día en que corre la prueba.
const inDays = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

test('los cargos de servicios se estiman aparte y se pueden quitar del saldo', async ({ page, pageErrors }) => {
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  const contract = (id: string, number: string, currency: string) => ({
    id, company_id: COMPANY_ID, contract_number: number, name: 'Internet oficina', status: 'active', active: true,
    start_date: inDays(-7), end_date: inDays(20), billing_period: 'weekly', billing_interval: 1,
    next_charge_date: inDays(7), payment_term_days: 0, currency,
    partner: { name: 'Comercial del Sureste', display_name: null },
    lines: [{ quantity: 1, unit_price: 1000, tax_rate: 16, is_base_rate: true, active: true, valid_from: null, valid_to: null }]
  })
  const order = (id: string, name: string, type: 'sale' | 'purchase', total: number, due: string) => ({
    id, name, order_type: type, order_state: 'draft', active: true, amount_total: total, amount_paid: 0, amount_refunded: 0,
    currency: 'MXN', exchange_rate: 1, payment_due_date: due, confirmation_date: null, order_date: due, payment_status: 'unpaid'
  })

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown) => route.fulfill({ status: 200, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    if (pathname === '/rest/v1/rpc/get_partner_companies') {
      return reply([{ company_id: COMPANY_ID, company_name: 'Empresa de prueba', role: 'owner', is_default: true, is_primary: true }])
    }
    if (pathname === '/rest/v1/company') return reply([{ id: COMPANY_ID, name: 'Empresa de prueba', currency: 'MXN' }])
    if (pathname === '/rest/v1/service_contract') {
      return reply([contract(CONTRACT_ID, 'CT-000001', 'MXN'), contract(USD_CONTRACT_ID, 'CT-000002', 'USD')])
    }
    if (pathname === '/rest/v1/service_contract_charge') {
      return reply([
        { id: 'c1', service_contract_id: CONTRACT_ID, period_start: inDays(-7), order: order('o1', 'SO-0001', 'sale', 1160, inDays(-7)) },
        { id: 'c2', service_contract_id: CONTRACT_ID, period_start: inDays(0), order: order('o2', 'SO-0002', 'sale', 1160, inDays(0)) }
      ])
    }
    if (pathname === '/rest/v1/order' && request.url().includes('order_state=eq.posted')) {
      return reply([{ ...order('p1', 'PO-0001', 'purchase', 1000, inDays(0)), partner: { name: 'Proveedor', display_name: null } }])
    }
    return reply(pathname.startsWith('/rest/v1/rpc/') ? null : [])
  })

  await page.goto('/admin/reports/cash-flow')
  await expect(page.getByRole('columnheader', { name: 'Servicios (estimado)' })).toBeVisible()

  // El borrador de hoy más los cortes a 7 y 14 días: 3 × 1,160.
  await expect(page.getByText('Más $3,480.00 estimados de servicios')).toBeVisible()
  await expect(page.getByText('El saldo depende de tus servicios.')).toBeVisible()
  await expect(page.getByText(/otra moneda.*CT-000002/)).toBeVisible()

  const unconfirmed = page.locator('section', { hasText: 'Cargos de servicios sin confirmar' })
  await expect(unconfirmed.getByRole('link', { name: 'SO-0001' })).toHaveAttribute('href', '/admin/orders/o1')
  await expect(unconfirmed.getByRole('link', { name: 'SO-0002' })).toHaveCount(0)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true })

  await page.getByLabel('Sumar al saldo los cargos estimados de servicios').uncheck()
  await expect(page.getByText('El saldo queda en rojo la semana')).toBeVisible()
  await expect(page.getByText('El saldo depende de tus servicios.')).toHaveCount(0)
  expect(pageErrors).toEqual([])
})
