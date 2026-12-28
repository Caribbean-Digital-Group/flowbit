import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Fusionar contactos duplicados (TRY-123) contra un Supabase simulado en el navegador.
 * El movimiento de datos lo prueba scripts/ci/check-partner-merge.sql; aquí, la pantalla.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const contact = (id: string, name: string, email: string | null, created_at: string) => ({
  id, name, display_name: null, email, phone: null, mobile: null, vat: null, company_type: 'company', user_id: null, active: true, credit_limit: 0, created_at,
})

const openAs = async (page: Page, role: 'owner' | 'member', blocker: string | null = null) => {
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  }
  const me = { id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }
  let contacts = [
    contact('p-old', 'Café del Centro SA de CV', 'hola@cafe.test', '2026-01-01T00:00:00Z'),
    contact('p-new', 'CAFE DEL CENTRO', null, '2026-03-01T00:00:00Z'),
    contact('p-other', 'Taller Ruiz', 'taller@ruiz.test', '2026-02-01T00:00:00Z'),
  ]
  const merges: unknown[] = []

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
    if (pathname === '/rest/v1/rpc/preview_partner_merge') return reply({ blocker, moved: { sales: 3, purchases: 0, leads: 1 } })
    if (pathname === '/rest/v1/rpc/merge_partner') {
      const body = request.postDataJSON()
      merges.push(body)
      contacts = contacts.filter(c => c.id !== body.p_source)
      return reply({ merge_id: 'm-1', target_id: body.p_target, moved: {} })
    }

    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': searchParams.get('id')?.startsWith('in.') ? contacts : [me],
      '/rest/v1/rel_partner_company': contacts.map(c => ({ id: `r-${c.id}`, partner_id: c.id })),
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', is_active: true }],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })

  await page.goto('/?redirect=/admin/partners/duplicates', { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Contactos duplicados' })).toBeVisible()
  return merges
}

test('propone los repetidos, muestra qué se mueve y fusiona', async ({ page, pageErrors }) => {
  const merges = await openAs(page, 'owner')
  const group = page.getByRole('region', { name: 'Posibles duplicados de Café del Centro SA de CV' })
  await expect(group.getByText('Mismo nombre')).toBeVisible()
  await expect(page.getByText('Taller Ruiz')).toHaveCount(0)

  await group.getByRole('button', { name: 'Revisar fusión' }).click()
  const dialog = page.getByRole('dialog', { name: 'Fusionar contacto' })
  await expect(dialog.getByText('3 órdenes de venta')).toBeVisible()
  await expect(dialog.getByText('1 lead', { exact: true })).toBeVisible()
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  expect(merges).toEqual([])
  await dialog.getByRole('button', { name: 'Fusionar', exact: true }).click()

  await expect(page.getByText('se fusionó en «Café del Centro SA de CV»')).toBeVisible()
  await expect(page.getByText('No hay contactos que parezcan repetidos.')).toBeVisible()
  expect(merges).toEqual([{ p_company_id: COMPANY_ID, p_source: 'p-new', p_target: 'p-old' }])
  expect(pageErrors).toEqual([])
})

test('se puede elegir otro contacto para conservar y un bloqueo impide fusionar', async ({ page }) => {
  await openAs(page, 'owner', 'source_is_employee')
  await page.getByRole('radio').nth(1).check()
  await page.getByRole('button', { name: 'Revisar fusión' }).click()
  const dialog = page.getByRole('dialog', { name: 'Fusionar contacto' })
  await expect(dialog.getByRole('alert')).toContainText('Este contacto es un empleado')
  await expect(dialog.getByRole('button', { name: 'Fusionar', exact: true })).toBeDisabled()
})

test('un member no puede fusionar', async ({ page }) => {
  await openAs(page, 'member')
  await expect(page.getByText('Solo un owner o admin de la empresa puede fusionar contactos.')).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(0)
})
