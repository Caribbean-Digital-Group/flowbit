import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Aviso de contacto parecido (TRY-153) contra un Supabase simulado en el navegador:
 * al capturar un contacto, en el alta rápida del POS, en un lead (TRY-156) y al importar por CSV. Nunca impide guardar.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

interface Contact { id: string, name: string, [key: string]: unknown }

const contact = (id: string, name: string, extra: Record<string, unknown> = {}): Contact => ({
  id, name, display_name: null, email: null, phone: null, mobile: null, vat: null, company_type: 'company',
  user_id: null, active: true, credit_limit: 0, created_at: '2026-01-01T00:00:00Z', ...extra,
})

const openAt = async (page: Page, path: string): Promise<Contact[]> => {
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  }
  const me = { id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }
  const contacts = [contact('p-1', 'Café del Centro SA de CV', { email: 'hola@cafe.test', phone: '+52 55 1234 5678' })]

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
    if (pathname === '/rest/v1/rpc/create_partner_for_company') {
      const { p_partner } = request.postDataJSON()
      const created = contact(`p-${contacts.length + 1}`, p_partner.name, p_partner)
      contacts.push(created)
      return reply(created)
    }

    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': searchParams.get('id')?.startsWith('in.') ? contacts : [me],
      '/rest/v1/rel_partner_company': contacts.map(c => ({ id: `r-${c.id}`, partner_id: c.id })),
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role: 'owner', is_default: true }],
      '/rest/v1/pos_session': [{ id: 's-1', company_id: COMPANY_ID, register_id: 'reg-1', status: 'open' }],
      '/rest/v1/pos_register': [{ id: 'reg-1', company_id: COMPANY_ID, name: 'Caja 1', default_partner_id: null }],
      '/rest/v1/v_crm_leads': [{ id: 'l-1', company_id: COMPANY_ID, name: 'Lead abierto', stage_id: 'st-1', partner_id: null, contact_name: 'Laura', contact_email: 'hola@cafe.test' }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', is_active: true }],
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })

  await page.goto(`/?redirect=${path}`, { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await page.waitForURL(url => url.pathname === path)
  return contacts
}

test('al crear un contacto avisa si ya existe uno parecido y deja guardar', async ({ page, pageErrors }) => {
  const contacts = await openAt(page, '/admin/partners/create')
  await page.getByPlaceholder('Nombre del partner').fill('Otro nombre')
  await expect(page.getByText('Ya existe un contacto parecido')).toHaveCount(0)

  await page.getByPlaceholder('+52 55 1234 5678').fill('5512345678')
  const notice = page.getByRole('status').filter({ hasText: 'Ya existe un contacto parecido' })
  await expect(notice).toContainText('Café del Centro SA de CV')
  await expect(notice).toContainText('Tiene el mismo teléfono')
  await expect(notice.getByRole('link')).toHaveAttribute('href', '/admin/partners/p-1')

  await page.getByRole('button', { name: 'Guardar' }).first().click()
  await expect.poll(() => contacts.length).toBe(2)
  expect(pageErrors).toEqual([])
})

test('el alta rápida del POS ofrece usar el cliente que ya existe', async ({ page, pageErrors }) => {
  const contacts = await openAt(page, '/admin/partners')
  await expect(page.getByText('Café del Centro SA de CV')).toBeVisible()
  await page.goto('/pos/terminal?session=s-1')
  await expect(page.getByText('Caja 1').first()).toBeVisible()
  await page.keyboard.press('F3')
  await page.getByRole('button', { name: '+ Alta rápida de cliente' }).click()
  await page.getByPlaceholder('Nombre del cliente *').fill('Café')
  await page.getByPlaceholder('Teléfono o correo').fill('hola@cafe.test')
  await expect(page.getByText('Tiene el mismo correo')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Crear y asociar' })).toBeEnabled()

  await page.getByRole('button', { name: 'Usar a Café del Centro SA de CV' }).click()
  await expect(page.getByText('Cliente del ticket')).toHaveCount(0)
  await expect(page.getByText('Café del Centro SA de CV')).toBeVisible()
  expect(contacts).toHaveLength(1)
  expect(pageErrors).toEqual([])
})

test('un lead ofrece usar el contacto que ya existe', async ({ page, pageErrors }) => {
  const contacts = await openAt(page, '/admin/crm/leads/create')
  await page.getByPlaceholder('Juan Pérez').fill('Laura')
  await expect(page.getByText('Ya existe un contacto parecido')).toHaveCount(0)
  await page.getByPlaceholder('juan@empresa.com').fill('hola@cafe.test')
  await expect(page.getByText('Tiene el mismo correo')).toBeVisible()

  await page.getByRole('button', { name: 'Usar a Café del Centro SA de CV' }).click()
  await expect(page.getByText('Ya existe un contacto parecido')).toHaveCount(0)
  await expect(page.getByLabel('Partner vinculado')).toHaveText('Café del Centro SA de CV')
  expect(contacts).toHaveLength(1)
  expect(pageErrors).toEqual([])
})

test('el detalle de un lead avisa al editarlo, no al consultarlo', async ({ page, pageErrors }) => {
  await openAt(page, '/admin/crm/leads/l-1')
  await expect(page.getByRole('heading', { name: 'Lead abierto' })).toBeVisible()
  await expect(page.getByText('Ya existe un contacto parecido')).toHaveCount(0)
  await page.getByRole('button', { name: 'Editar' }).first().click()
  await expect(page.getByText('Tiene el mismo correo')).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('un lead crea a otra persona con el mismo nombre y hereda su correo', async ({ page, pageErrors }) => {
  const contacts = await openAt(page, '/admin/crm/leads/create')
  await page.getByPlaceholder('Juan Pérez').fill('Café del Centro')
  await page.getByPlaceholder('juan@empresa.com').fill('otra@cafe.test')
  await expect(page.getByText('Tiene el mismo nombre')).toBeVisible()
  await page.getByRole('button', { name: 'Crear nuevo contacto' }).click()
  await expect.poll(() => contacts.length).toBe(2)
  expect(contacts[1]).toMatchObject({ name: 'Café del Centro', email: 'otra@cafe.test', company_type: 'person' })
  await expect(page.getByRole('button', { name: 'Crear nuevo contacto' })).toHaveCount(0)
  expect(pageErrors).toEqual([])
})

test('importar dos veces el mismo CSV omite las filas repetidas en un paso', async ({ page, pageErrors }) => {
  const contacts = await openAt(page, '/admin/partners')
  const csv = 'nombre,tipo,correo\nCafé Centro,empresa,HOLA@cafe.test\nTaller Ruiz,empresa,taller@ruiz.test\nLuis,persona,mal\n'
  const file = { name: 'contactos.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }
  const dialog = page.getByRole('dialog', { name: 'Importar contactos desde CSV' })

  await page.getByRole('button', { name: 'Importar CSV' }).click()
  await dialog.getByLabel('Archivo CSV de contactos').setInputFiles(file)
  await expect(dialog).toContainText('Fila 2: «Café Centro» se parece a «Café del Centro SA de CV» (mismo correo)')
  await expect(dialog).toContainText('Fila 4: Correo «mal» no válido')
  await dialog.getByRole('button', { name: 'Importar 1 contactos' }).click()
  await expect(dialog).toHaveCount(0)
  expect(contacts.map(c => c.name)).toEqual(['Café del Centro SA de CV', 'Taller Ruiz'])

  await page.getByRole('button', { name: 'Importar CSV' }).click()
  await dialog.getByLabel('Archivo CSV de contactos').setInputFiles(file)
  await expect(dialog).toContainText('2 parecidos')
  await expect(dialog.getByRole('button', { name: 'Importar 0 contactos' })).toBeDisabled()
  await dialog.getByLabel('Omitir los que se parecen a otro contacto').uncheck()
  await expect(dialog.getByRole('button', { name: 'Importar 2 contactos' })).toBeEnabled()
  expect(pageErrors).toEqual([])
})
