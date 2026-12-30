import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Invitar al equipo por correo (TRY-141) contra un Supabase simulado en el navegador.
 * Permisos, destinatario y límites los prueba scripts/ci/check-team-invitation-email.sql.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const COMPANY_ID = '00000000-0000-4000-8000-0000000000c1'
const MAIL_ID = '00000000-0000-4000-8000-0000000000e1'

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const openTeam = async (page: Page, dispatch: { status: string, error?: string }): Promise<string[]> => {
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  }
  const calls: string[] = []
  const members: Record<string, unknown>[] = []

  await page.route('**/api/notifications/dispatch', route => route.fulfill({
    json: { status: 'ok', processed: 1, results: [{ id: MAIL_ID, ...dispatch }] },
  }))
  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

    if (pathname === '/auth/v1/token') {
      const exp = Math.floor(Date.now() / 1000) + 3600
      const access_token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
      return reply({ access_token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user })
    }
    if (pathname === '/auth/v1/user') return reply(user)
    if (pathname === '/rest/v1/rpc/invite_partner_by_email') {
      const { p_email, p_role } = request.postDataJSON()
      members.push({
        relationship_id: 'rel-1', partner_id: 'p-2', company_id: COMPANY_ID, role: p_role, invitation_status: 'pending',
        is_active: true, relationship_type: 'team', partner_name: 'luis', partner_email: p_email, invited_at: '2026-12-29T00:00:00Z',
      })
      return reply('rel-1')
    }
    if (pathname === '/rest/v1/rpc/queue_team_invitation_email') {
      calls.push(request.postDataJSON().p_relationship_id)
      return reply(MAIL_ID)
    }

    const rows: Record<string, unknown[]> = {
      '/rest/v1/partner': [{ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true }],
      '/rest/v1/rpc/get_partner_companies': [{ company_id: COMPANY_ID, company_name: 'Demo', role: 'owner', is_default: true }],
      '/rest/v1/company': [{ id: COMPANY_ID, name: 'Demo', display_name: 'Demo', is_active: true }],
      '/rest/v1/rpc/get_company_members': members,
    }
    const found = rows[pathname] ?? []
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply(found)
    return found.length ? reply(found[0]) : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })

  await page.goto('/?redirect=/admin/team', { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await page.getByRole('button', { name: 'Invitar miembro' }).click()
  await page.getByPlaceholder('persona@empresa.com').fill('luis@example.test')
  await page.getByPlaceholder('persona@empresa.com').press('Enter')
  return calls
}

test('invitar manda el correo y se puede reenviar', async ({ page, pageErrors }) => {
  const calls = await openTeam(page, { status: 'sent' })
  await expect(page.getByText('Invitación enviada a luis@example.test.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Reenviar invitación a luis@example.test' }).click()
  await expect(page.getByText('Invitación reenviada a luis@example.test.')).toBeVisible()
  expect(calls).toEqual(['rel-1', 'rel-1'])
  expect(pageErrors).toEqual([])
})

test('si el correo no sale, la invitación queda y se explica qué hacer', async ({ page, pageErrors }) => {
  await openTeam(page, { status: 'skipped', error: 'El servidor de correo no está configurado.' })
  await expect(page.getByText('La invitación de luis@example.test está pendiente, pero el correo no salió')).toBeVisible()
  await expect(page.getByText('El servidor de correo no está configurado.')).toBeVisible()
  await expect(page.getByPlaceholder('persona@empresa.com')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reenviar invitación a luis@example.test' })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('el enlace para quien no tiene cuenta abre el registro y conserva el destino', async ({ page }) => {
  await page.goto('/?registro=1&redirect=/admin/invitations', { waitUntil: 'networkidle' })
  await expect.poll(() => new URL(page.url()).search).toBe('?redirect=/admin/invitations')
  await expect(page.getByText('Confirmar contraseña').first()).toBeVisible()
})
