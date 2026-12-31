import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** Vendedor en la orden (TRY-158) contra un Supabase simulado. Las reglas reales las prueba check-order-salesperson.sql. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const ORDER_ID = '00000000-0000-4000-8000-0000000000d1'
const ANA = '00000000-0000-4000-8000-0000000000e1'
const LUIS = '00000000-0000-4000-8000-0000000000e2'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const open = async (page: Page, role: 'owner' | 'member') => {
  const writes: Record<string, unknown>[] = []
  const names: Record<string, string> = { [ANA]: 'Ana', [LUIS]: 'Luis' }
  let seller = ANA
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    const order = () => ({
      id: ORDER_ID, company_id: COMPANY_ID, name: 'SO-000001', order_type: 'sale', order_state: 'posted', active: true,
      currency: 'MXN', order_date: '2026-11-10', amount_total: 116, payment_status: 'unpaid', delivery_status: 'pending',
      partner_name: 'Cliente', salesperson_partner_id: seller, salesperson_name: names[seller]
    })
    if (pathname === '/rest/v1/order' && request.method() === 'PATCH') {
      const body = request.postDataJSON() as Record<string, unknown>
      writes.push(body)
      seller = String(body.salesperson_partner_id)
      return request.headers().accept?.includes('vnd.pgrst.object') ? reply(order()) : reply([order()])
    }
    const member = (id: string) => ({ partner_id: id, partner_name: names[id], partner_display_name: null, partner_user_id: USER_ID, is_active: true, invitation_status: 'accepted', role: 'member' })
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: ANA, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/rpc/get_company_members': [member(ANA), member(LUIS)],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/v_orders': [order()],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(`/admin/orders/${ORDER_ID}`, { waitUntil: 'networkidle' })
  return writes
}

test('el owner cambia el vendedor de una orden confirmada', async ({ page, pageErrors }) => {
  const writes = await open(page, 'owner')
  await expect(page.locator('#order-salesperson')).toHaveValue('Ana')
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByRole('button', { name: 'Cambiar vendedor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Cambiar vendedor' })
  await expect(dialog.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  await dialog.getByLabel('Vendedor').click()
  await page.getByText('Luis', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#order-salesperson')).toHaveValue('Luis')
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ salesperson_partner_id: LUIS })
  expect(pageErrors).toEqual([])
})

test('un miembro ve el vendedor, pero no puede cambiarlo', async ({ page }) => {
  await open(page, 'member')
  await expect(page.locator('#order-salesperson')).toHaveValue('Ana')
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await expect(page.getByRole('button', { name: 'Duplicar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cambiar vendedor' })).toHaveCount(0)
})
