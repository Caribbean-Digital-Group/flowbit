import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Servicios (TRY-169, TRY-170, TRY-172) contra un Supabase simulado. Permisos, ciclo de vida y generación de
 * cargos reales: check-service-contracts.sql y check-service-charges.sql.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const OTHER_USER_ID = '00000000-0000-4000-8000-0000000000a2'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const CONTRACT_ID = '00000000-0000-4000-8000-0000000000d1'
const ANA = '00000000-0000-4000-8000-0000000000e1'
const CUSTOMER = '00000000-0000-4000-8000-0000000000e9'
const RATE = '00000000-0000-4000-8000-0000000000f1'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const ORDER_ID = '00000000-0000-4000-8000-0000000000f9'

// Lo que cada pantalla le pide al resumen de servicios (TRY-172).
let summaryRequests: Record<string, unknown>[] = []
// Vence en 12 días: el texto del aviso no depende del día en que corre la prueba.
const inDays = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const open = async (page: Page, role: 'owner' | 'member', path: string, initialStatus: 'draft' | 'active' = 'draft') => {
  const calls: { name: string; body: unknown }[] = []
  summaryRequests = []
  let status: string = initialStatus
  // Un servicio que ya estaba activo tiene su corte vencido; el que se activa en la prueba cobra en su inicio.
  let nextCharge: string | null = initialStatus === 'active' ? '2026-12-15' : null
  let charged = false
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, code = 200) => route.fulfill({ status: code, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    const contract = () => ({
      id: CONTRACT_ID, company_id: COMPANY_ID, contract_number: 'CT-000001', name: 'Internet oficina', partner_id: CUSTOMER,
      salesperson_partner_id: ANA, service_type_id: null, lead_id: null, start_date: '2027-01-15', end_date: '2028-01-14',
      billing_period: 'monthly', billing_interval: 1, next_charge_date: nextCharge,
      payment_term_days: 15, expiry_notice_days: 30, currency: 'MXN', description: 'Fibra 200 Mb', terms: null, internal_notes: null,
      status, paused_at: null, cancelled_at: null, cancel_reason: null, active: true,
      created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
      // El borrador lo creó otra persona: un miembro no lo edita.
      created_by: role === 'owner' ? USER_ID : OTHER_USER_ID, updated_by: null,
      partner: { id: CUSTOMER, name: 'Comercial del Sureste', display_name: null },
      salesperson: { id: ANA, name: 'Ana', display_name: null },
      service_type: null
    })
    if (pathname === '/rest/v1/rpc/activate_service_contract') {
      calls.push({ name: 'activate_service_contract', body: request.postDataJSON() })
      status = 'active'
      nextCharge = '2027-01-15'
      return reply(contract())
    }
    if (pathname === '/rest/v1/rpc/generate_service_contract_charge') {
      calls.push({ name: 'generate_service_contract_charge', body: request.postDataJSON() })
      charged = true
      nextCharge = '2027-01-15'
      return reply({ generated: 1, order_ids: [ORDER_ID], next_charge_date: nextCharge })
    }
    // El dashboard funciona sin KPI ni foto: aquí solo importa la tarjeta de servicios.
    if (/get_(sales_kpis|dashboard_snapshot)$/.test(pathname)) return reply(null)
    if (pathname === '/rest/v1/rpc/service_contract_summary') {
      summaryRequests.push(request.postDataJSON())
      return reply({
        active_count: 3,
        recurring: [{ currency: 'MXN', amount: 7066.67, contracts: 3 }],
        expiring_count: 1,
        expiring: [{ id: CONTRACT_ID, contract_number: 'CT-000001', name: 'Internet oficina', end_date: inDays(12), status: 'active', partner_name: 'Comercial del Sureste' }],
        pending_count: 6,
        pending: [{
          id: '00000000-0000-4000-8000-0000000000b3', order_id: ORDER_ID, order_name: 'SO-000051', amount_total: 1160, currency: 'MXN',
          contract_id: CONTRACT_ID, contract_number: 'CT-000001', contract_name: 'Internet oficina',
          partner_name: 'Comercial del Sureste', period_start: '2026-12-15', period_end: '2027-01-14'
        }]
      })
    }
    const order = {
      id: ORDER_ID, name: 'SO-000051', order_state: 'draft', order_date: '2026-12-15', payment_status: 'unpaid',
      is_paid: false, amount_total: 1160, amount_paid: 0, payment_due_date: '2026-12-30'
    }
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: ANA, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/service_contract': [contract()],
      '/rest/v1/service_contract_line': [{
        id: '00000000-0000-4000-8000-0000000000b1', company_id: COMPANY_ID, service_contract_id: CONTRACT_ID, product_id: RATE,
        description: 'Tarifa mensual', quantity: 1, unit_price: 1000, tax_rate: 16, is_base_rate: true, sequence: 0,
        valid_from: null, valid_to: null, active: true, product: { id: RATE, name: 'Tarifa mensual', display_name: null, is_rate: true }
      }],
      '/rest/v1/service_contract_event': [{
        id: '00000000-0000-4000-8000-0000000000b2', company_id: COMPANY_ID, service_contract_id: CONTRACT_ID, event_type: 'created',
        note: null, details: { contract_number: 'CT-000001' }, actor_partner_id: ANA, created_at: '2026-12-01T00:00:00Z', created_by: USER_ID,
        actor: { id: ANA, name: 'Ana', display_name: null }
      }],
      '/rest/v1/service_contract_charge': charged
        ? [{
            id: '00000000-0000-4000-8000-0000000000b3', company_id: COMPANY_ID, service_contract_id: CONTRACT_ID,
            period_start: '2026-12-15', period_end: '2027-01-14', order_id: ORDER_ID, amount_untaxed: 1000,
            status: 'generated', active: true, order
          }]
        : [],
      '/rest/v1/order': charged ? [order] : [],
      '/rest/v1/product': [{ id: RATE, name: 'Tarifa mensual', display_name: null, is_rate: true, sale_price: 1000, tax_rate: 16 }],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(path, { waitUntil: 'networkidle' })
  return calls
}

test('el listado muestra el contrato con su tarifa y periodicidad', async ({ page, pageErrors }) => {
  await open(page, 'owner', '/admin/services')
  const row = page.getByRole('row', { name: /CT-000001/ })
  await expect(row).toContainText('Internet oficina')
  await expect(row).toContainText('Comercial del Sureste')
  await expect(row).toContainText('$1,000.00')
  await expect(row).toContainText('Mensual')
  await expect(row).toContainText('Borrador')
  expect(pageErrors).toEqual([])
})

test('el owner activa un servicio en borrador', async ({ page, pageErrors }) => {
  const calls = await open(page, 'owner', `/admin/services/${CONTRACT_ID}`)
  await expect(page.getByRole('heading', { name: 'Internet oficina' })).toBeVisible()
  await expect(page.getByText('Tarifa base', { exact: true })).toBeVisible()
  await expect(page.getByText('$1,160.00').first()).toBeVisible()
  await page.getByRole('button', { name: 'Activar servicio' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Activar servicio' })
  await expect(dialog).toContainText('15 ene 2027')
  await dialog.getByRole('button', { name: 'Activar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Activo', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cambiar tarifa' })).toBeVisible()
  expect(calls).toEqual([{ name: 'activate_service_contract', body: { p_id: CONTRACT_ID } }])
  expect(pageErrors).toEqual([])
})

test('un miembro ve el servicio de otra persona, pero no lo activa ni lo edita', async ({ page, pageErrors }) => {
  await open(page, 'member', `/admin/services/${CONTRACT_ID}`)
  await expect(page.getByRole('heading', { name: 'Internet oficina' })).toBeVisible()
  await expect(page.getByText('Un owner o administrador lo activa')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Activar servicio' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Agregar cargo extra' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0)
  expect(pageErrors).toEqual([])
})

test('el owner genera el cargo pendiente y lo ve con su orden en borrador', async ({ page, pageErrors }) => {
  const calls = await open(page, 'owner', `/admin/services/${CONTRACT_ID}`, 'active')
  await expect(page.getByText('Hay un cargo pendiente desde el 15 dic 2026')).toBeVisible()
  await expect(page.getByText('Todavía no se ha generado ningún cargo.')).toBeVisible()
  await page.getByRole('button', { name: 'Generar ahora' }).click()
  await expect(page.getByText('Se generó 1 orden en borrador')).toBeVisible()
  const row = page.getByRole('row', { name: /SO-000051/ })
  await expect(row).toContainText('15 dic 2026 – 14 ene 2027')
  await expect(row).toContainText('$1,000.00')
  await expect(row).toContainText('$1,160.00')
  await expect(row).toContainText('Por revisar')
  await expect(row.getByRole('link', { name: 'SO-000051' })).toHaveAttribute('href', `/admin/orders/${ORDER_ID}`)
  await expect(page.getByRole('button', { name: 'Generar ahora' })).toHaveCount(0)
  expect(calls).toEqual([{ name: 'generate_service_contract_charge', body: { p_id: CONTRACT_ID } }])
  expect(pageErrors).toEqual([])
})

test('un miembro ve que hay un cargo pendiente, pero no lo genera', async ({ page, pageErrors }) => {
  await open(page, 'member', `/admin/services/${CONTRACT_ID}`, 'active')
  await expect(page.getByText('Hay un cargo pendiente desde el 15 dic 2026')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generar ahora' })).toHaveCount(0)
  expect(pageErrors).toEqual([])
})

test('el listado resume el ingreso recurrente, los cargos por revisar y lo que está por vencer', async ({ page, pageErrors }) => {
  await open(page, 'owner', '/admin/services')
  const overview = page.getByTestId('services-overview')
  await expect(overview.getByTestId('services-mrr')).toHaveText('$7,067')
  await expect(overview).toContainText('3 servicios activos')
  await expect(overview.getByTestId('services-pending-count')).toHaveText('6')
  await expect(overview.getByTestId('services-expiring-count')).toHaveText('1')
  await expect(overview.getByRole('link', { name: /SO-000051 · Comercial del Sureste/ })).toHaveAttribute('href', `/admin/orders/${ORDER_ID}`)
  await expect(overview).toContainText('y 5 más')
  await expect(overview.getByRole('link', { name: /CT-000001 · Comercial del Sureste/ })).toContainText('Vence en 12 días')
  expect(pageErrors).toEqual([])
})

test('el dashboard muestra el resumen de servicios con enlace al listado', async ({ page, pageErrors }) => {
  await open(page, 'owner', '/admin')
  const overview = page.getByTestId('services-overview')
  await expect(overview.getByRole('heading', { name: 'Servicios', exact: true })).toBeVisible()
  await expect(overview.getByTestId('services-mrr')).toHaveText('$7,067')
  await expect(overview.getByRole('link', { name: 'Ver servicios →' })).toHaveAttribute('href', '/admin/services')
  expect(pageErrors).toEqual([])
})

test('la campana avisa de los cargos por revisar y de los servicios por vencer', async ({ page, pageErrors }) => {
  await open(page, 'owner', `/admin/services/${CONTRACT_ID}`)
  await page.getByRole('button', { name: /Tareas asignadas/ }).click()
  await expect(page.getByText('Cargos de servicios por revisar')).toBeVisible()
  await expect(page.getByRole('button', { name: /En borrador: confirma para cobrar/ })).toContainText('SO-000051')
  await expect(page.getByRole('button', { name: /Vence en 12 días/ })).toContainText('CT-000001')
  // Owner/admin ven los de toda la empresa.
  expect(summaryRequests.every(body => !('p_salesperson_partner_id' in body))).toBe(true)
  await page.getByRole('button', { name: /En borrador: confirma para cobrar/ }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/orders/${ORDER_ID}`))
  expect(pageErrors).toEqual([])
})

test('a un miembro la campana solo le avisa de los servicios que vende', async ({ page, pageErrors }) => {
  await open(page, 'member', `/admin/services/${CONTRACT_ID}`)
  await page.getByRole('button', { name: /Tareas asignadas/ }).click()
  await expect(page.getByText('Cargos de servicios por revisar')).toBeVisible()
  expect(summaryRequests.length).toBeGreaterThan(0)
  expect(summaryRequests.every(body => body.p_company_id === COMPANY_ID && body.p_salesperson_partner_id === ANA)).toBe(true)
  expect(pageErrors).toEqual([])
})
