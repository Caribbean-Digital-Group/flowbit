import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** Metas de venta (TRY-126) contra un Supabase simulado. Los permisos reales los prueba check-sales-targets.sql. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const ME = '00000000-0000-4000-8000-0000000000e1'
const LUIS = '00000000-0000-4000-8000-0000000000e2'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

interface TargetWrite { partner_id: string | null, year: number, month: number, amount: number }

const open = async (page: Page, role: 'owner' | 'member', path: string) => {
  // Lunes 16 de noviembre de 2026: quedan 11 días hábiles de 21.
  await page.clock.setFixedTime(new Date('2026-11-16T18:00:00Z'))
  const targets: Record<string, number> = { '2026-11:company': 21000, '2026-10:company': 18000, [`2026-10:${LUIS}`]: 5000 }
  const writes: TargetWrite[] = []
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.parse('2026-11-16T18:00:00Z') / 1000) + 3600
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
    if (pathname === '/rest/v1/rpc/get_sales_target_progress') {
      const { p_year, p_month } = request.postDataJSON() as { p_year: number, p_month: number }
      const row = (id: string | null, name: string | null, sold: number) =>
        ({ partner_id: id, partner_name: name, target: targets[`${p_year}-${p_month}:${id ?? 'company'}`] ?? 0, sold })
      const mine = [row(null, null, 10000), row(ME, 'Ana', 4000)]
      return reply(role === 'owner' ? [...mine, row(LUIS, 'Luis', 6000)] : mine)
    }
    // El dashboard funciona sin KPI ni foto: aquí solo importa la tarjeta de metas.
    if (/get_(sales_kpis|dashboard_snapshot)$/.test(pathname)) return reply(null)
    if (pathname === '/rest/v1/sales_target' && request.method() === 'POST') {
      for (const entry of request.postDataJSON() as TargetWrite[]) {
        writes.push(entry)
        targets[`${entry.year}-${entry.month}:${entry.partner_id ?? 'company'}`] = entry.amount
      }
      return route.fulfill({ status: 201, headers })
    }
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: ME, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(path, { waitUntil: 'networkidle' })
  return writes
}

test('el owner ve el avance, copia el mes anterior y guarda solo lo que cambió', async ({ page, pageErrors }) => {
  const writes = await open(page, 'owner', '/admin/sales-targets')
  await expect(page.getByRole('heading', { name: 'noviembre de 2026' })).toBeVisible()
  const company = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Toda la empresa' }) })
  await expect(company).toContainText('47 % de la meta')
  await expect(company).toContainText('$1,000.00 por día hábil (11 restantes)')
  await expect(company).toContainText('En ritmo')

  await page.getByRole('button', { name: 'Copiar del mes anterior' }).click()
  await expect(page.getByLabel('Meta de Toda la empresa')).toHaveValue('18000')
  await expect(page.getByLabel('Meta de Luis')).toHaveValue('5000')
  await expect(page.getByLabel('Meta de Ana')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeDisabled()

  await page.getByLabel('Meta de Toda la empresa').fill('$21,000')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Metas guardadas')
  expect(writes.map(({ partner_id, year, month, amount }) => ({ partner_id, year, month, amount })))
    .toEqual([{ partner_id: LUIS, year: 2026, month: 11, amount: 5000 }])
  await expect(page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Luis' }) })).toContainText('Cumplida')
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeEnabled()
  expect(pageErrors).toEqual([])
})

test('un miembro ve la meta de la empresa y la suya, sin editar', async ({ page }) => {
  await open(page, 'member', '/admin/sales-targets')
  await expect(page.getByRole('heading', { name: 'Toda la empresa' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ana', exact: true })).toBeVisible()
  await expect(page.getByLabel('Meta de Toda la empresa')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(0)
})

test('el dashboard muestra la meta del mes solo si existe', async ({ page }) => {
  await open(page, 'member', '/admin')
  const card = page.getByRole('region', { name: 'Metas de venta de noviembre' })
  await expect(card).toContainText('Meta de la empresa')
  await expect(card).toContainText('$10,000 de $21,000')
  await expect(card).not.toContainText('Tu meta')
})
