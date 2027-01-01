import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Del lead ganado al servicio (TRY-171) contra un Supabase simulado. Las reglas del contrato
 * (borrador de un miembro, vendedor, lead de la misma empresa) se prueban en check-service-contracts.sql.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const CONTRACT_ID = '00000000-0000-4000-8000-0000000000d1'
const LEAD_ID = '00000000-0000-4000-8000-0000000000d7'
const ANA = '00000000-0000-4000-8000-0000000000e1'
const LUIS = '00000000-0000-4000-8000-0000000000e2'
const CUSTOMER = '00000000-0000-4000-8000-0000000000e9'
const NEW_CUSTOMER = '00000000-0000-4000-8000-0000000000e8'
const RATE = '00000000-0000-4000-8000-0000000000f1'
const STAGE_OPEN = '00000000-0000-4000-8000-000000000051'
const STAGE_WON = '00000000-0000-4000-8000-000000000052'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

interface Scenario {
  role?: 'owner' | 'member'
  /** El lead llega sin contacto ligado. */
  withoutPartner?: boolean
  won?: boolean
  /** La empresa ya tiene tipos de servicio: usa el módulo. */
  servicesInUse?: boolean
}

const open = async (page: Page, path: string, scenario: Scenario = {}) => {
  const { role = 'owner', withoutPartner = false, servicesInUse = true } = scenario
  let won = scenario.won ?? false
  const calls: { name: string; body: unknown }[] = []
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.addInitScript(value => localStorage.setItem('sb-example-auth-token', value),
    JSON.stringify({ access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }))

  const lead = () => ({
    id: LEAD_ID, company_id: COMPANY_ID, lead_number: 7, name: 'Internet para la oficina',
    stage_id: won ? STAGE_WON : STAGE_OPEN, stage_name: won ? 'Ganado' : 'Propuesta', stage_color: 'emerald',
    is_won: won, is_lost: false, partner_id: withoutPartner ? null : CUSTOMER,
    contact_name: 'Laura Pérez', contact_company: 'Comercial del Sureste', contact_email: 'laura@example.test', contact_phone: null,
    responsible_partner_id: LUIS, description: 'Fibra 200 Mb simétricos', origin: 'other', priority: 'medium',
    amount: 12000, currency: 'MXN', probability: 60, tags: [], active: true, kanban_sequence: 1,
    created_at: '2026-12-01T00:00:00Z', order_count: 0, open_activity_count: 0, days_in_stage: 2, is_rotting: false
  })
  const contract = {
    id: CONTRACT_ID, company_id: COMPANY_ID, contract_number: 'CT-000002', name: 'Internet para la oficina', partner_id: CUSTOMER,
    salesperson_partner_id: LUIS, service_type_id: null, lead_id: LEAD_ID, start_date: '2027-01-15', end_date: '2028-01-14',
    billing_period: 'monthly', billing_interval: 1, next_charge_date: null, payment_term_days: 0, expiry_notice_days: 30,
    currency: 'MXN', description: null, terms: null, internal_notes: null, status: 'draft', paused_at: null, cancelled_at: null,
    cancel_reason: null, active: true, created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z',
    created_by: USER_ID, updated_by: null,
    partner: { id: CUSTOMER, name: 'Comercial del Sureste', display_name: null },
    salesperson: { id: LUIS, name: 'Luis', display_name: null }, service_type: null
  }
  const partnerRow = (id: string, name: string) => ({ id, name, display_name: null, email: null, phone: null, company_type: 'company', active: true })
  const member = (partnerId: string, name: string, userId: string) => ({
    partner_id: partnerId, partner_name: name, partner_display_name: null, partner_user_id: userId, is_active: true,
    role: 'member', relationship_type: 'team', invitation_status: 'accepted'
  })

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' }
    const reply = (body: unknown, code = 200) => route.fulfill({ status: code, headers, json: body })
    const method = request.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/user') return reply(user)

    // Conteos (`head: true`): deciden si la empresa usa Servicios.
    if (method === 'HEAD') {
      const total = pathname === '/rest/v1/service_type' && servicesInUse ? 1 : 0
      return route.fulfill({ status: 200, headers: { ...headers, 'content-range': `*/${total}` } })
    }
    if (pathname === '/rest/v1/crm_lead' && method === 'PATCH') {
      const body = request.postDataJSON() as { stage_id?: string }
      calls.push({ name: 'update_lead', body })
      if (body.stage_id === STAGE_WON) won = true
      return reply(lead())
    }
    if (pathname === '/rest/v1/service_contract' && method === 'POST') {
      const body = request.postDataJSON() as { partner_id: string }
      calls.push({ name: 'create_contract', body })
      return reply({ ...contract, partner_id: body.partner_id }, 201)
    }
    if (pathname === '/rest/v1/service_contract_line' && method === 'POST') {
      calls.push({ name: 'add_line', body: request.postDataJSON() })
      return reply([], 201)
    }
    if (pathname === '/rest/v1/rpc/create_partner_for_company') {
      calls.push({ name: 'create_partner', body: request.postDataJSON() })
      return reply(partnerRow(NEW_CUSTOMER, 'Laura Pérez'))
    }
    if (pathname === '/rest/v1/rpc/activate_service_contract') {
      calls.push({ name: 'activate_service_contract', body: request.postDataJSON() })
      return reply({ ...contract, status: 'active', next_charge_date: '2027-01-15' })
    }

    const contractsOfLead = searchParams.get('lead_id') ? [contract] : []
    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': searchParams.get('user_id')
        ? [{ id: ANA, user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }]
        : [partnerRow(CUSTOMER, 'Comercial del Sureste')],
      '/rest/v1/rel_partner_company': [{ id: '00000000-0000-4000-8000-000000000061', partner_id: CUSTOMER }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role, is_default: true }],
      '/rest/v1/rpc/get_company_members': [member(ANA, 'Ana', USER_ID), member(LUIS, 'Luis', '00000000-0000-4000-8000-0000000000a2')],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', currency: 'MXN', is_active: true }],
      '/rest/v1/v_crm_leads': [lead()],
      '/rest/v1/crm_lead_stage': [
        { id: STAGE_OPEN, company_id: COMPANY_ID, name: 'Propuesta', sequence: 1, color: 'indigo', is_won: false, is_lost: false, probability: 60, active: true },
        { id: STAGE_WON, company_id: COMPANY_ID, name: 'Ganado', sequence: 2, color: 'emerald', is_won: true, is_lost: false, probability: 100, active: true }
      ],
      '/rest/v1/service_contract': pathname === '/rest/v1/service_contract' && searchParams.get('id') ? [contract] : contractsOfLead,
      '/rest/v1/product': [{ id: RATE, name: 'Tarifa mensual', display_name: null, is_rate: true, sale_price: 1000, tax_rate: 16, active: true }]
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  await page.goto(path, { waitUntil: 'networkidle' })
  return calls
}

test('al ganar un lead se ofrece crear su servicio y se puede omitir', async ({ page, pageErrors }) => {
  await open(page, `/admin/crm/leads/${LEAD_ID}`)
  await page.getByTitle('Mover a: Ganado').click()

  const dialog = page.getByRole('dialog', { name: '¿Crear el servicio de este cliente?' })
  await expect(dialog).toContainText('Internet para la oficina')
  await dialog.getByRole('button', { name: 'Ahora no' }).click()
  await expect(dialog).toBeHidden()

  // El lead ganado conserva el acceso en su pestaña «Servicios».
  await page.getByRole('button', { name: /^Servicios/ }).click()
  await page.getByRole('button', { name: 'Crear servicio' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/services/create\\?lead=${LEAD_ID}`))
  expect(pageErrors).toEqual([])
})

test('una empresa que no usa Servicios gana el lead sin que se le pregunte', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/crm/leads/${LEAD_ID}`, { servicesInUse: false })
  await page.getByTitle('Mover a: Ganado').click()
  await expect.poll(() => calls.some(c => c.name === 'update_lead')).toBe(true)
  await expect(page.getByText('Ganado').first()).toBeVisible()
  await expect(page.getByRole('dialog', { name: '¿Crear el servicio de este cliente?' })).toBeHidden()
  expect(pageErrors).toEqual([])
})

test('el alta llega con los datos del lead y guarda su origen', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/services/create?lead=${LEAD_ID}`, { won: true })

  await expect(page.getByRole('status').filter({ hasText: 'Servicio del lead' })).toContainText('#7 · Internet para la oficina')
  await expect(page.locator('#service-name')).toHaveValue('Internet para la oficina')

  await page.locator('#service-end-date').fill('2028-01-14')
  await page.getByRole('button', { name: 'Guardar' }).click()

  await expect.poll(() => calls.find(c => c.name === 'create_contract')?.body).toMatchObject({
    lead_id: LEAD_ID,
    partner_id: CUSTOMER,
    salesperson_partner_id: LUIS,
    name: 'Internet para la oficina',
    description: 'Fibra 200 Mb simétricos'
  })
  await expect(page).toHaveURL(new RegExp(`/admin/services/${CONTRACT_ID}$`))
  expect(pageErrors).toEqual([])
})

test('un miembro no hereda al responsable del lead como vendedor', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/services/create?lead=${LEAD_ID}`, { role: 'member', won: true })
  await page.locator('#service-end-date').fill('2028-01-14')
  await page.getByRole('button', { name: 'Guardar' }).click()

  await expect.poll(() => calls.find(c => c.name === 'create_contract')?.body).toMatchObject({
    lead_id: LEAD_ID,
    salesperson_partner_id: ANA
  })
  expect(pageErrors).toEqual([])
})

test('si el lead no tiene contacto, el alta lo pide antes de guardar', async ({ page, pageErrors }) => {
  const calls = await open(page, `/admin/services/create?lead=${LEAD_ID}`, { won: true, withoutPartner: true })

  await expect(page.getByText('Este lead todavía no tiene un contacto.')).toBeVisible()
  await page.locator('#service-end-date').fill('2028-01-14')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('alert')).toContainText('Elige el cliente del servicio.')
  expect(calls.some(c => c.name === 'create_contract')).toBe(false)

  await page.getByRole('button', { name: 'Crear contacto «Laura Pérez»' }).click()
  await expect(page.getByText('Este lead todavía no tiene un contacto.')).toBeHidden()
  await page.getByRole('button', { name: 'Guardar' }).click()

  expect(calls.find(c => c.name === 'create_partner')?.body).toMatchObject({ p_partner: { name: 'Laura Pérez', email: 'laura@example.test' } })
  await expect.poll(() => calls.find(c => c.name === 'create_contract')?.body).toMatchObject({ lead_id: LEAD_ID, partner_id: NEW_CUSTOMER })
  // El lead se queda con el contacto del servicio.
  await expect.poll(() => calls.find(c => c.name === 'update_lead')?.body).toMatchObject({ partner_id: NEW_CUSTOMER })
  expect(pageErrors).toEqual([])
})
