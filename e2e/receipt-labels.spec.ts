import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Etiquetas de lo recibido (TRY-133) contra un Supabase simulado en el navegador:
 * la opción aparece solo en entradas confirmadas y propone una copia por pieza recibida.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const PICKING_ID = '00000000-0000-4000-8000-0000000000d1'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const product = (id: string, name: string, sku: string | null) => ({
  id, company_id: COMPANY_ID, name, display_name: null, sku, barcode: null, sale_price: 50, currency: 'MXN', tracking: 'none',
})

const line = (id: string, product_id: string, quantity: number, done: number | null = null) => ({
  id, product_id, quantity, done_quantity: done, scanned_at: done === null ? null : '2026-12-27T10:00:00Z',
  is_partial: done !== null && done !== quantity, tracking_type: 'none', lot_name: null, serial_number: null, sequence: 10,
})

const catalog = [product('p-coffee', 'Café molido', 'CAF-500'), product('p-tea', 'Té verde', null)]
// Archivado después de recibirlo: no viene en el catálogo activo.
const archived = product('p-old', 'Azúcar morena', 'AZU-1')

const mockSupabase = async (page: Page, picking: { type: string, status: string }) => {
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  }
  const company = { id: COMPANY_ID, name: 'Demo', display_name: 'Demo', is_active: true }
  const header = { id: PICKING_ID, company_id: COMPANY_ID, name: 'PICK-1', order_name: 'PO-1', order_id: 'o-1', warehouse_id: 'w-1', notes: null, is_partial: false, ...picking }

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

    if (pathname === '/auth/v1/token') {
      const exp = Math.floor(Date.now() / 1000) + 3600
      const access_token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
      return reply({ access_token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user })
    }
    if (pathname === '/auth/v1/user') return reply(user)

    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role: 'owner', is_default: true }],
      '/rest/v1/company': [company],
      '/rest/v1/v_pickings': [header],
      '/rest/v1/picking': [header],
      '/rest/v1/picking_line': [
        line('l-1', 'p-coffee', 10, 8), line('l-2', 'p-coffee', 1.5), line('l-3', 'p-tea', 2), line('l-4', 'p-old', 3), line('l-5', 'p-missing', 4, 0),
      ],
      '/rest/v1/product': searchParams.get('id') === 'eq.p-old' ? [archived] : catalog,
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
}

const openPicking = async (page: Page): Promise<void> => {
  await page.goto(`/?redirect=/admin/pickings/${PICKING_ID}`, { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await expect(page.getByText('Código QR del picking')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'PICK-1' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await expect(page.getByText('Imprimir ticket')).toBeVisible()
}

test('una entrada confirmada propone una etiqueta por pieza recibida', async ({ page, pageErrors }) => {
  await mockSupabase(page, { type: 'entrada', status: 'confirmado' })
  await openPicking(page)
  await page.getByText('Imprimir etiquetas').click()

  const dialog = page.getByRole('dialog', { name: 'Imprimir etiquetas' })
  await expect(dialog.getByLabel('Copias de Café molido')).toHaveValue('10') // 8 escaneadas + 1.5 → 10
  await expect(dialog.getByLabel('Copias de Azúcar morena')).toHaveValue('3')
  await expect(dialog.getByLabel('Copias de Té verde')).toHaveValue('2')
  await expect(dialog).toContainText('Té verde: no tiene código de barras ni SKU')
  await expect(dialog).toContainText('13 etiqueta(s)')
  await expect(dialog.getByRole('spinbutton')).toHaveCount(3)
  expect(pageErrors).toEqual([])
})

for (const picking of [{ type: 'salida', status: 'confirmado' }, { type: 'entrada', status: 'publicado' }]) {
  test(`una ${picking.type} en estado ${picking.status} no ofrece etiquetas`, async ({ page }) => {
    await mockSupabase(page, picking)
    await openPicking(page)
    await expect(page.getByText('Imprimir etiquetas')).toHaveCount(0)
  })
}
