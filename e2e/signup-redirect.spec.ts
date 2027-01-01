import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** El destino del registro sobrevive a la confirmación del correo (TRY-155), con un Supabase simulado. */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')
const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }

/** `resends`: correos de confirmación pedidos de nuevo, con su destino (TRY-163). */
const mockSupabase = async (page: Page, resends: { email: string; redirect: string }[] = []): Promise<string[]> => {
  const signups: string[] = []
  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/signup') {
      signups.push(searchParams.get('redirect_to') ?? '')
      return reply(user)
    }
    if (pathname === '/auth/v1/resend') {
      const { email } = request.postDataJSON() as { email: string }
      resends.push({ email, redirect: searchParams.get('redirect_to') ?? '' })
      // Como Supabase: el límite por correo solo aparece con cuentas que existen.
      return email === 'limite@example.test'
        ? reply({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'rate limit' }, 429)
        : reply({})
    }
    if (pathname === '/auth/v1/token') return reply({ code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }, 400)
    if (pathname === '/auth/v1/user') return reply(user)
    if (!request.headers().accept?.includes('vnd.pgrst.object')) return reply([])
    return pathname === '/rest/v1/partner'
      ? reply({ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true })
      : reply({ code: 'PGRST116', message: 'no rows' }, 406)
  })
  return signups
}

test('el registro manda el destino en el enlace de confirmación', async ({ page, pageErrors }) => {
  const signups = await mockSupabase(page)
  await page.goto('/?registro=1&redirect=/admin/invitations', { waitUntil: 'networkidle' })
  await page.locator('#register-email').fill('ana@example.test')
  await page.locator('#register-password').fill('una-contraseña')
  await page.locator('#register-confirm-password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()
  await expect(page.getByText('Revisa tu correo para confirmar tu cuenta')).toBeVisible()
  expect(signups).toEqual(['http://localhost:3000/confirm?redirect=%2Fadmin%2Finvitations'])
  expect(pageErrors).toEqual([])
})

test('al confirmar en un navegador sin sesión se abre el destino, sin el token en la dirección', async ({ page, pageErrors }) => {
  await mockSupabase(page)
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', exp }), 'c2ln'].join('.')
  await page.goto(`/confirm?redirect=%2Fadmin%2Finvitations#access_token=${token}&refresh_token=refresh&expires_in=3600&expires_at=${exp}&token_type=bearer&type=signup`)
  await expect(page).toHaveURL('http://localhost:3000/admin/invitations')
  expect(pageErrors).toEqual([])
})

test('con el enlace vencido ofrece iniciar sesión y conserva el destino', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('/confirm?redirect=%2Fadmin%2Finvitations#error=access_denied&error_code=otp_expired&error_description=expired')
  await page.getByRole('link', { name: 'Iniciar sesión' }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('redirect')).toBe('/admin/invitations')
  await expect(page.locator('#password')).toBeVisible()
})

test('un destino ajeno se ignora', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('/confirm?redirect=https://evil.example#error=access_denied')
  await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/?redirect=/admin')
})

const RESENT = 'Si ese correo tiene una cuenta por confirmar'
const CONFIRM_URL = 'http://localhost:3000/confirm?redirect=%2Fadmin%2Finvitations'

test('después de registrarse se puede pedir otro correo al pasar la espera', async ({ page, pageErrors }) => {
  await page.clock.install()
  const resends: { email: string; redirect: string }[] = []
  await mockSupabase(page, resends)
  await page.goto('/?registro=1&redirect=/admin/invitations', { waitUntil: 'networkidle' })
  await page.locator('#register-email').fill('ana@example.test')
  await page.locator('#register-password').fill('una-contraseña')
  await page.locator('#register-confirm-password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()
  await expect(page.getByRole('button', { name: /Reenviar correo en \d+ s/ })).toBeDisabled()
  await page.clock.runFor(61_000)
  await page.getByRole('button', { name: 'Reenviar correo', exact: true }).click()
  await expect(page.getByText(RESENT)).toBeVisible()
  await expect(page.getByRole('button', { name: /Reenviar correo en \d+ s/ })).toBeDisabled()
  expect(resends).toEqual([{ email: 'ana@example.test', redirect: CONFIRM_URL }])
  expect(pageErrors).toEqual([])
})

test('al iniciar sesión sin confirmar lo explica en español y ofrece otro correo', async ({ page, pageErrors }) => {
  const resends: { email: string; redirect: string }[] = []
  await mockSupabase(page, resends)
  await page.goto('/?redirect=/admin/invitations', { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
  await expect(page.getByText('Aún no confirmas tu correo')).toBeVisible()
  await page.getByRole('button', { name: 'Reenviar correo', exact: true }).click()
  await expect(page.getByText(RESENT)).toBeVisible()
  expect(resends).toEqual([{ email: 'ana@example.test', redirect: CONFIRM_URL }])
  expect(pageErrors).toEqual([])
})

test('con el enlace vencido pide el correo y no revela si la cuenta existe', async ({ page }) => {
  const resends: { email: string; redirect: string }[] = []
  await mockSupabase(page, resends)
  await page.goto('/confirm?redirect=%2Fadmin%2Finvitations#error=access_denied&error_code=otp_expired', { waitUntil: 'networkidle' })
  await page.locator('#resend-email').fill('limite@example.test')
  await page.getByRole('button', { name: 'Reenviar correo', exact: true }).click()
  await expect(page.getByText(RESENT)).toBeVisible()
  expect(resends).toEqual([{ email: 'limite@example.test', redirect: CONFIRM_URL }])
})
