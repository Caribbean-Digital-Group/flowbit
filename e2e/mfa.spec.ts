import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Verificación en dos pasos (TRY-113) contra un Supabase simulado en el navegador.
 * Comprueba las pantallas y el orden de las llamadas; que la base rechace una sesión sin código
 * lo prueba scripts/ci/check-tenant-isolation.sql.
 */
const VALID_CODE = '123456'
const USER_ID = '00000000-0000-4000-8000-0000000000a1'

interface FakeFactor {
  id: string
  friendly_name: string
  factor_type: 'totp'
  status: 'verified' | 'unverified'
  created_at: string
  updated_at: string
}

const factor = (id: string, name: string, status: FakeFactor['status']): FakeFactor => ({
  id, friendly_name: name, factor_type: 'totp', status, created_at: '2026-12-20T12:00:00Z', updated_at: '2026-12-20T12:00:00Z',
})

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

const mockSupabase = async (page: Page, initialFactors: FakeFactor[] = []) => {
  const state = { factors: initialFactors, aal: 'aal1', restCalls: [] as string[] }

  const user = () => ({
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', factors: state.factors,
  })
  const session = () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', aal: state.aal, exp }), 'c2ln'].join('.')
    return { access_token: token, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: user() }
  }

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

    if (pathname === '/auth/v1/token') return reply(session())
    if (pathname === '/auth/v1/user') return reply(user())
    if (pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers })
    if (pathname === '/auth/v1/factors') {
      const { friendly_name } = request.postDataJSON() as { friendly_name: string }
      const created = factor(`factor-${state.factors.length + 1}`, friendly_name, 'unverified')
      state.factors = [...state.factors, created]
      return reply({ id: created.id, type: 'totp', friendly_name, totp: { qr_code: '<svg/>', secret: 'ABCDEFGHIJKLMNOP', uri: 'otpauth://totp/Flowbit:ana?secret=ABCDEFGHIJKLMNOP' } })
    }
    const [, factorId, action] = /^\/auth\/v1\/factors\/([^/]+)(?:\/(\w+))?$/.exec(pathname) ?? []
    if (action === 'challenge') return reply({ id: 'challenge-1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 })
    if (action === 'verify') {
      const { code } = request.postDataJSON() as { code: string }
      if (code !== VALID_CODE) return reply({ code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }, 422)
      state.factors = state.factors.map(item => item.id === factorId ? { ...item, status: 'verified' as const } : item)
      state.aal = 'aal2'
      return reply(session())
    }
    if (factorId && request.method() === 'DELETE') {
      state.factors = state.factors.filter(item => item.id !== factorId)
      if (!state.factors.length) state.aal = 'aal1'
      return reply({ id: factorId })
    }

    state.restCalls.push(pathname)
    const single = request.headers().accept?.includes('vnd.pgrst.object')
    if (pathname === '/rest/v1/partner' && single) {
      return reply({ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true })
    }
    return single ? reply({ code: 'PGRST116', message: 'no rows' }, 406) : reply([])
  })
  return state
}

const signIn = async (page: Page, path = '/'): Promise<void> => {
  await page.goto(path, { waitUntil: 'networkidle' })
  await page.locator('#email').fill('ana@example.test')
  await page.locator('#password').fill('una-contraseña')
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click()
}

test.describe('Verificación en dos pasos', () => {
  test('sin activarla, se entra como siempre', async ({ page }) => {
    await mockSupabase(page)
    await signIn(page, '/?redirect=/admin/profile')
    await expect(page).toHaveURL(/^[^?]+\/admin\/profile$/)
    await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible()
  })

  test('con ella activa, pide el código antes de cargar datos', async ({ page }) => {
    const state = await mockSupabase(page, [factor('factor-1', 'Mi teléfono', 'verified')])
    await signIn(page, '/?redirect=/admin/profile')
    await expect(page.locator('#mfa-code')).toBeVisible()
    expect(state.restCalls).toEqual([])

    // Recargar una ruta privada no salta el código y conserva el destino.
    await page.goto('/admin/profile')
    await expect(page.locator('#mfa-code')).toBeVisible()
    await expect(page).toHaveURL(/redirect=\/admin\/profile/)
    expect(state.restCalls).toEqual([])

    await page.locator('#mfa-code').fill('000000')
    await page.getByRole('button', { name: 'Verificar' }).click()
    await expect(page.getByRole('alert')).toContainText('El código no es correcto')

    await page.locator('#mfa-code').fill('123 456')
    await page.getByRole('button', { name: 'Verificar' }).click()
    await expect(page).toHaveURL(/^[^?]+\/admin\/profile$/)
  })

  test('«Usar otra cuenta» vuelve al inicio de sesión', async ({ page }) => {
    await mockSupabase(page, [factor('factor-1', 'Mi teléfono', 'verified')])
    await signIn(page)
    await page.getByRole('button', { name: 'Usar otra cuenta' }).click()
    await expect(page.locator('#password')).toBeVisible()
  })

  test('se activa y se quita desde el perfil', async ({ page }) => {
    // Un registro abandonado no estorba para empezar otro.
    const state = await mockSupabase(page, [factor('abandoned', 'Mi teléfono', 'unverified')])
    await signIn(page, '/?redirect=/admin/profile')

    const section = page.getByRole('region', { name: 'Verificación en dos pasos' })
    await section.getByRole('button', { name: 'Activar' }).click()
    await section.getByRole('button', { name: 'Continuar' }).click()
    await expect(section.getByAltText('Código QR para tu app de autenticación')).toBeVisible()
    await expect(section.getByText('ABCD EFGH IJKL MNOP')).toBeVisible()
    await section.locator('#mfa-enroll-code').fill(VALID_CODE)
    await section.getByRole('button', { name: 'Confirmar' }).click()
    await expect(section.getByText('Activa', { exact: true })).toBeVisible()
    expect(state.factors.map(item => [item.friendly_name, item.status])).toEqual([['Mi teléfono', 'verified']])

    await section.getByRole('button', { name: 'Quitar Mi teléfono' }).click()
    await section.getByRole('button', { name: 'Sí, quitar' }).click()
    await expect(section.getByText('Inactiva', { exact: true })).toBeVisible()
    expect(state.factors).toEqual([])
  })

  test('restablecer la contraseña también pide el código', async ({ page }) => {
    await mockSupabase(page, [factor('factor-1', 'Mi teléfono', 'verified')])
    const token = [encode({ alg: 'HS256' }), encode({ sub: USER_ID, aal: 'aal1', exp: Math.floor(Date.now() / 1000) + 3600 }), 'c2ln'].join('.')
    await page.goto(`/reset-password#access_token=${token}&refresh_token=refresh&expires_in=3600&token_type=bearer&type=recovery`)
    await page.locator('#mfa-code').fill(VALID_CODE)
    await expect(page.locator('#new-password')).toHaveCount(0)
    await page.getByRole('button', { name: 'Verificar' }).click()
    await expect(page.locator('#new-password')).toBeVisible()
  })
})
