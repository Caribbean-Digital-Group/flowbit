import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** Del lead ganado al servicio (TRY-171), contra un Supabase simulado. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const CONTRACT_ID = '00000000-0000-4000-8000-0000000000d1'
const ANA = '00000000-0000-4000-8000-0000000000e1'
const LUIS = '00000000-0000-4000-8000-0000000000e2'
const CUSTOMER = '00000000-0000-4000-8000-0000000000e9'
const RATE = '00000000-0000-4000-8000-0000000000f1'
const LEAD_ID = '00000000-0000-4000-8000-0000000000aa'
const OPEN_STAGE = '00000000-0000-4000-8000-0000000000b1'
const WON_STAGE = '00000000-0000-4000-8000-0000000000b2'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

interface Options {
  role?: 'owner' | 'member'
  activationFails?: boolean
}

interface Call { name: string; body: Record<string, unknown> }

const open = async (page: Page, path: string, { role = 'owner', activationFails = false }: Options = {}): Promise<Call[]> => {
  const calls: Call[] = []
  let won = false
  let leadPartner: string | null = null
  let status = 'draft'
  let created = false
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  const stage = (id: string, name: string, sequence: number, isWon: boolean) => ({
    id, company_id: COMPANY_ID, name, sequence, is_won: isWon, is_lost: false, color: 'indigo', probability: null,
    rotting_days: null, description: null, active: true
  })
  const lead = () => ({
    id: LEAD_ID, company_id: COMPANY_ID, lead_number: 7, name: 'Internet oficina matriz', description: 'Fibra de 200 Mb',
    stage_id: won ? WON_STAGE : OPEN_STAGE, stage_name: won ? 'Ganado' : 'Propuesta', stage_color: 'indigo',
    is_won: won, is_lost: false, partner_id: leadPartner, partner_display_name: null,
    contact_name: 'Rosa Canul', contact_company: 'Comercial del Sureste', contact_email: 'rosa@example.test', contact_phone: null,
    responsible_partner_id: LUIS, responsible_display_name: 'Luis', amount: 12000, currency: 'MXN', probability: 50,
    priority: 'medium', origin: 'other', tags: [], kanban_sequence: 1000, days_in_stage: 1, is_rotting: false,
    open_activity_count: 1, overdue_activity_count: 0, order_count: 0, active: true, created_at: '2026-12-01T00:00:00Z'
  })
  const contract = () => ({
    id: CONTRACT_ID, company_id: COMPANY_ID, contract_number: 'CT-000001', name: 'Internet oficina matriz', partner_id: CUSTOMER,
    salesperson_partner_id: LUIS, service_type_id: null, lead_id: LEAD_ID, start_date: '2027-01-15', end_date: '2028-01-14',
    billing_period: 'monthly', billing_interval: 1, next_charge_date: null, payment_term_days: 0, expiry_notice_days: 30,
    currency: 'MXN', description: 'Fibra de 200 Mb', terms: null, internal_notes: null, status, paused_at: null, cancelled_at: null,
    cancel_reason: null, active: true, created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', created_by: USER_ID, updated_by: null,
    partner: { id: CUSTOMER, name: 'Rosa Canul', display_name: null }, salesperson: { id: LUIS, name: 'Luis', display_name: null },
    service_type: null, lead: { id: LEAD_ID, name: 'Internet oficina matriz', lead_number: 7 }
  })
  const member = (id: string, name: string) => ({
    partner_id: id, partner_user_id: USER_ID, partner_name: name, partner_display_name: null, is_active: true, invitation_status: 'accepted', role: 'owner'
  })
  const customer = { id: CUSTOMER, name: 'Rosa Canul', display_name: null, email: 'rosa@example.test', phone: null, active: true }

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, code = 200) => route.fulfill({ status: code, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)
    const record = (name: string) => calls.push({ name, body: request.postDataJSON() })

    if (pathname === '/rest/v1/crm_lead' && request.method() === 'PATCH') {
      record('update_lead')
      const body = request.postDataJSON() as { stage_id?: string; partner_id?: string }
      if (body.stage_id) won = body.stage_id === WON_STAGE
      if (body.partner_id) leadPartner = body.partner_id
      return reply(lead())
    }
    if (pathname === '/rest/v1/rpc/create_partner_for_company') { record('create_partner'); return reply(customer) }
    if (pathname === '/rest/v1/service_contract' && request.method() === 'POST') { record('create_contract'); created = true; return reply(contract(), 201) }
    if (pathname === '/rest/v1/service_contract_line' && request.method() === 'POST') { record('add_line'); return reply(null, 201) }
    if (pathname === '/rest/v1/rpc/activate_service_contract') {
      record('activate')
      if (activationFails) return reply({ code: 'P0001', message: 'El contrato ya terminó.' }, 400)
      status = 'active'
      return reply(contract())
    }
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: ANA, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/rpc/get_company_members': [member(ANA, 'Ana'), member(LUIS, 'Luis')],
      '/rest/v1/crm_lead_stage': [stage(OPEN_STAGE, 'Propuesta', 10, false), stage(WON_STAGE, 'Ganado', 20, true)],
      '/rest/v1/v_crm_leads': [lead()],
      '/rest/v1/service_contract': created ? [contract()] : [],
      '/rest/v1/product': [{ id: RATE, name: 'Tarifa mensual', display_name: null, is_rate: true, sale_price: 1000, tax_rate: 16 }]
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(path, { waitUntil: 'networkidle' })
  return calls
}

const offer = (page: Page) => page.getByRole('dialog', { name: '¿Crear el servicio de este cliente?' })

/** Completa lo que el lead no trae: cliente, vigencia y tarifa. */
const completeService = async (page: Page) => {
  await expect(page.locator('#service-name')).toHaveValue('Internet oficina matriz')
  await expect(page.locator('#service-description')).toHaveValue('Fibra de 200 Mb')
  await expect(page.getByText('Falta el cliente')).toBeVisible()
  await page.getByRole('button', { name: 'Crear contacto' }).click()
  await expect(page.getByText('Falta el cliente')).toHaveCount(0)
  await page.locator('#service-start-date').fill('2027-01-15')
  await page.locator('#service-end-date').fill('2028-01-14')
  await page.locator('#service-rate-product').click()
  await page.getByRole('option', { name: 'Tarifa mensual' }).click()
}

test('del lead ganado al servicio activo, con su contacto y su vendedor', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/crm/leads/${LEAD_ID}`)
  await page.getByRole('button', { name: 'Ganado', exact: true }).click()
  await offer(page).getByRole('button', { name: 'Crear servicio' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/services/create\\?lead=${LEAD_ID}$`))
  await completeService(page)
  await page.getByLabel('Activar el servicio al guardar').check()
  await page.getByRole('button', { name: 'Guardar' }).first().click()
  await expect(page).toHaveURL(new RegExp(`/admin/services/${CONTRACT_ID}$`))
  await expect(page.getByRole('link', { name: '#7 · Internet oficina matriz' })).toHaveAttribute('href', `/admin/crm/leads/${LEAD_ID}`)
  expect(calls.map(c => c.name)).toEqual(['update_lead', 'create_partner', 'create_contract', 'update_lead', 'add_line', 'activate'])
  expect(calls[2]?.body).toMatchObject({ lead_id: LEAD_ID, partner_id: CUSTOMER, salesperson_partner_id: LUIS, company_id: COMPANY_ID })
  expect(calls[3]?.body).toMatchObject({ partner_id: CUSTOMER })
  expect(pageErrors).toEqual([])
})

test('un miembro crea el servicio en borrador, a su nombre', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/services/create?lead=${LEAD_ID}`, { role: 'member' })
  await expect(page.getByText('El responsable del lead es Luis. Un owner o administrador puede ponerlo como vendedor.')).toBeVisible()
  await completeService(page)
  await expect(page.getByLabel('Activar el servicio al guardar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar' }).first().click()
  await expect(page).toHaveURL(new RegExp(`/admin/services/${CONTRACT_ID}$`))
  expect(calls.find(c => c.name === 'create_contract')?.body).toMatchObject({ salesperson_partner_id: ANA })
  expect(calls.some(c => c.name === 'activate')).toBe(false)
  expect(pageErrors).toEqual([])
})

test('si no se puede activar, el servicio queda en borrador y la ficha dice por qué', async ({ page }) => {
  await open(page, `/admin/services/create?lead=${LEAD_ID}`, { activationFails: true })
  await completeService(page)
  await page.getByLabel('Activar el servicio al guardar').check()
  await page.getByRole('button', { name: 'Guardar' }).first().click()
  await expect(page.getByRole('alert').filter({ hasText: 'no se pudo activar: El contrato ya terminó.' })).toBeVisible()
  await expect(page.getByText('Borrador', { exact: true })).toBeVisible()
})

test('omitir la pregunta conserva el botón y permite no volver a preguntar', async ({ page, pageErrors }) => {
  await open(page, `/admin/crm/leads/${LEAD_ID}`)
  await page.getByRole('button', { name: 'Ganado', exact: true }).click()
  await offer(page).getByLabel('No volver a preguntar en este navegador').check()
  await offer(page).getByRole('button', { name: 'Ahora no' }).click()
  await expect(offer(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Servicios', exact: true }).last().click()
  await expect(page.getByRole('button', { name: 'Crear servicio' })).toBeVisible()
  await page.getByRole('button', { name: 'Propuesta', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Crear servicio' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ganado', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Crear servicio' })).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  expect(pageErrors).toEqual([])
})

test('en el tablero, «Deshacer» aparece al cerrar la pregunta', async ({ page, pageErrors }) => {
  await open(page, '/admin/crm/kanban')
  await page.getByRole('button', { name: 'Acciones para Internet oficina matriz' }).click()
  await page.getByRole('menuitem', { name: 'Marcar como ganado' }).click()
  await expect(offer(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Deshacer' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(offer(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeVisible()
  expect(pageErrors).toEqual([])
})
