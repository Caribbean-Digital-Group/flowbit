import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** «Por vendedor» en el reporte de ventas (TRY-162), con un Supabase simulado. Permisos y sumas: check-sales-by-seller.sql. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const ANA = '00000000-0000-4000-8000-0000000000e1'
const LUIS = '00000000-0000-4000-8000-0000000000e2'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const entry = (order: string, seller: string | null, amount: number) => ({
  company_id: COMPANY_ID, occurred_at: '2026-11-10T12:00:00+00:00', kind: 'collection', order_type: 'sale', channel: 'dashboard',
  order_id: order, order_name: order, partner_id: null, payment_method_id: null, source: 'dashboard', document_id: `pago-${order}`,
  amount, amount_net: amount / 1.16, product_id: null, quantity: null, salesperson_partner_id: seller
})
const LEDGER = [entry('SO-000001', ANA, 116), entry('SO-000002', LUIS, 232), entry('SO-000003', null, 58)]

const open = async (page: Page, role: 'owner' | 'member'): Promise<URLSearchParams[]> => {
  const ledgerQueries: URLSearchParams[] = []
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))
  const aging = { total: 0, count: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 }
  const kpis = {
    from: '2026-11-01', to: '2026-11-30',
    totals: { collected: 406, reimbursed: 0, net_collected: 406, net_revenue: 350, tax_collected: 56, cogs: 0, purchases_paid: 0, paying_orders: 3, units_sold: 0, gross_margin: 350, margin_percent: 100, net_cash_flow: 406, average_ticket: 135.33, currency: 'MXN' },
    by_channel: [], monthly: [], by_payment_method: [], top_products: [], by_campaign: [], receivables: aging, payables: { total: 0, count: 0 },
    pending_deliveries: { orders: 0, units: 0, value: 0 }, refunds: { count: 0, total: 0, reimbursed: 0 },
    orders_confirmed: { count: 3, total: 406, untaxed: 350 }
  }
  const sellers = [
    { partner_id: LUIS, partner_name: 'Luis', net_collected: 232, net_revenue: 200, orders: 1 },
    { partner_id: ANA, partner_name: 'Ana', net_collected: 116, net_revenue: 100, orders: 1 },
    { partner_id: null, partner_name: null, net_collected: 58, net_revenue: 50, orders: 1 }
  ]
  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, code = 200) => route.fulfill({ status: code, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    if (pathname === '/rest/v1/rpc/get_sales_kpis') return reply(kpis)
    if (pathname === '/rest/v1/v_revenue_ledger') {
      ledgerQueries.push(searchParams)
      const seller = searchParams.get('salesperson_partner_id')
      return reply(LEDGER.filter(row => !seller || seller === `eq.${row.salesperson_partner_id}` || (seller === 'is.null' && !row.salesperson_partner_id)))
    }
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: ANA, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/rpc/get_sales_by_seller': role === 'owner' ? sellers : sellers.filter(s => s.partner_id === ANA)
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto('/admin/reports/sales', { waitUntil: 'networkidle' })
  return ledgerQueries
}

const section = (page: Page) => page.getByRole('region', { name: 'Por vendedor' })

const exportCsv = async (page: Page): Promise<string> => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar libro (CSV)' }).click()])
  const chunks: Buffer[] = []
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks).toString('utf8')
}

test('el owner ve a todo el equipo y las órdenes de una persona', async ({ page, pageErrors }) => {
  const queries = await open(page, 'owner')
  await expect(section(page).getByRole('row', { name: /Luis/ })).toContainText('$232.00')
  await expect(section(page).getByRole('row', { name: /Sin vendedor/ })).toContainText('$58.00')
  await section(page).getByRole('button', { name: 'Luis' }).click()
  await expect(section(page).getByRole('link', { name: 'SO-000002' })).toHaveAttribute('href', '/admin/orders/SO-000002')
  await expect(section(page).getByRole('link', { name: 'SO-000001' })).toHaveCount(0)
  await section(page).getByRole('button', { name: 'Sin vendedor' }).click()
  await expect(section(page).getByRole('link', { name: 'SO-000003' })).toBeVisible()
  expect(queries.map(q => q.get('salesperson_partner_id'))).toEqual([`eq.${LUIS}`, 'is.null'])
  const csv = await exportCsv(page)
  expect(csv).toContain('Vendedor')
  expect(csv).toMatch(/Luis.*SO-000002/)
  expect(pageErrors).toEqual([])
})

test('un miembro solo ve su renglón y el CSV no nombra a los demás', async ({ page, pageErrors }) => {
  await open(page, 'member')
  await expect(section(page).getByRole('row', { name: /Ana/ })).toContainText('$116.00')
  await expect(section(page).getByRole('row')).toHaveCount(2)
  const csv = await exportCsv(page)
  expect(csv).toMatch(/Otra persona.*SO-000002/)
  expect(csv).not.toContain('Luis')
  expect(pageErrors).toEqual([])
})
