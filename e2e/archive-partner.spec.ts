import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Archivar y restaurar un contacto (TRY-151) contra un Supabase simulado en el navegador.
 * El cambio debe ir por el RPC `update_partner_for_company`: un PATCH directo a `partner`
 * lo filtra el RLS y no archiva nada.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const PARTNER_ID = '00000000-0000-4000-8000-0000000000e1'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const openPartner = async (page: Page, allowed: boolean) => {
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  }
  const me = { id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }
  const contact = { id: PARTNER_ID, user_id: null, name: 'Café del Centro', email: null, company_type: 'company', active: true, credit_limit: 0 }
  const directWrites: string[] = []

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
    if (pathname === '/rest/v1/rpc/update_partner_for_company') {
      if (!allowed) return reply({ code: '42501', message: 'Only company owners or admins can update this partner' }, 403)
      Object.assign(contact, request.postDataJSON().p_updates)
      return reply(contact)
    }
    if (pathname === '/rest/v1/partner' && request.method() === 'PATCH') directWrites.push(request.url())

    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [searchParams.get('id') === `eq.${PARTNER_ID}` ? contact : me],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role: 'owner', is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', is_active: true }],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })

  await page.goto(`/?redirect=/admin/partners/${PARTNER_ID}`, { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Café del Centro' }).first()).toBeVisible()
  return { contact, directWrites }
}

test('archiva por el RPC y permite restaurar', async ({ page, pageErrors }) => {
  const { contact, directWrites } = await openPartner(page, true)
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByText('Archivar', { exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/partners$/)
  expect(contact.active).toBe(false)

  await page.goBack()
  await expect(page.getByText('Archivado', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByText('Restaurar', { exact: true }).click()
  await expect(page.getByText('Archivado', { exact: true })).toHaveCount(0)
  expect(contact.active).toBe(true)
  expect(directWrites).toEqual([])
  expect(pageErrors).toEqual([])
})

test('avisa si no se pudo archivar', async ({ page }) => {
  const { contact } = await openPartner(page, false)
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByText('Archivar', { exact: true }).click()
  await expect(page.getByText('No se pudo archivar el contacto')).toBeVisible()
  expect(contact.active).toBe(true)
})
