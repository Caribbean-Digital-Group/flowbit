import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** Orden de compra por correo (TRY-145) contra un Supabase simulado. Permisos, contenido y límites: check-purchase-order-email.sql. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const ORDER_ID = '00000000-0000-4000-8000-0000000000d1'
const MAIL_ID = '00000000-0000-4000-8000-0000000000f1'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

interface Options { enabled?: boolean, state?: 'draft' | 'posted', type?: 'sale' | 'purchase', dispatch?: { status: string, error?: string } }

const open = async (page: Page, { enabled = true, state = 'posted', type = 'purchase', dispatch = { status: 'sent' } }: Options = {}) => {
  const queued: Record<string, unknown>[] = []
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  await page.route('**/api/notifications/dispatch', route => route.fulfill({ json: { status: 'ok', processed: 1, results: [{ id: MAIL_ID, ...dispatch }] } }))
  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    if (pathname === '/rest/v1/rpc/purchase_order_email_defaults') return reply({ enabled, recipient: 'ventas@proveedor.test' })
    if (pathname === '/rest/v1/rpc/purchase_order_send_email') {
      queued.push(request.postDataJSON())
      return reply(MAIL_ID)
    }
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role: 'owner', is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/v_orders': [{
        id: ORDER_ID, company_id: COMPANY_ID, name: 'PO-000001', order_type: type, order_state: state, active: true,
        currency: 'MXN', order_date: '2027-01-02', amount_total: 158, payment_status: 'unpaid', partner_name: 'Proveedor'
      }],
      // La base registra el envío cuando el correo sale.
      '/rest/v1/order_supplier_email': queued.length && dispatch.status === 'sent'
        ? [{ id: 'e1', company_id: COMPANY_ID, order_id: ORDER_ID, recipient: queued[0]?.p_recipient, actor_name: 'Ana', created_at: '2027-01-02T16:00:00Z', created_by: USER_ID }]
        : [],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(`/admin/orders/${ORDER_ID}`, { waitUntil: 'networkidle' })
  return queued
}

test('enviar la orden al proveedor muestra a quién se envió', async ({ page, pageErrors }) => {
  const queued = await open(page)
  await page.getByRole('button', { name: 'Enviar al proveedor' }).click()
  const recipient = page.getByLabel('Correo del proveedor')
  await expect(recipient).toHaveValue('ventas@proveedor.test')
  if (process.env.SHOT) await page.locator('section', { hasText: 'Envío al proveedor' }).screenshot({ path: process.env.SHOT })

  await recipient.fill('no-es-correo')
  await page.getByRole('button', { name: 'Enviar orden' }).click()
  await expect(page.getByRole('alert')).toContainText('correo válido')
  expect(queued).toHaveLength(0)

  await recipient.fill('compras@proveedor.test')
  await page.getByRole('button', { name: 'Enviar orden' }).click()
  await expect(page.getByText('Orden enviada a compras@proveedor.test.')).toBeVisible()
  await expect(page.getByText(/Enviada a compras@proveedor\.test/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enviar de nuevo' })).toBeVisible()
  expect(queued).toHaveLength(1)
  expect(queued[0]).toMatchObject({ p_order_id: ORDER_ID, p_recipient: 'compras@proveedor.test' })
  expect(pageErrors).toEqual([])
})

test('si el correo no sale, explica el motivo y no aparece como enviada', async ({ page }) => {
  await open(page, { dispatch: { status: 'failed', error: 'El servidor rechazó la dirección.' } })
  await page.getByRole('button', { name: 'Enviar al proveedor' }).click()
  await page.getByRole('button', { name: 'Enviar orden' }).click()
  await expect(page.getByText('El servidor rechazó la dirección.')).toBeVisible()
  await expect(page.getByText(/Enviada a/)).toHaveCount(0)
})

test('con los correos apagados dice cómo activarlos', async ({ page }) => {
  await open(page, { enabled: false })
  await page.getByRole('button', { name: 'Enviar al proveedor' }).click()
  await expect(page.getByText('El envío por correo está desactivado')).toBeVisible()
  await expect(page.getByLabel('Correo del proveedor')).toHaveCount(0)
})

for (const options of [{ state: 'draft' }, { type: 'sale' }] as Options[]) {
  test(`no se ofrece en ${options.type === 'sale' ? 'una venta' : 'un borrador'}`, async ({ page }) => {
    await open(page, options)
    await expect(page.getByText('PO-000001').first()).toBeVisible()
    await expect(page.getByText('Envío al proveedor')).toHaveCount(0)
  })
}
