import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Cambio de contraseña con la sesión abierta (TRY-149) contra un Supabase simulado.
 * La persona tiene verificación en dos pasos: comprobar su contraseña no debe bajar de nivel su sesión.
 */
const USER_ID = '00000000-0000-4000-8000-0000000000a1'
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')
const tokenFor = (aal: string): string =>
  [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: USER_ID, role: 'authenticated', aal, exp: Math.floor(Date.now() / 1000) + 3600 }), 'c2ln'].join('.')

const mockSupabase = async (page: Page, { othersFail = false } = {}) => {
  const state = { password: 'clave-actual', updatedWith: [] as string[], logouts: [] as string[] }
  const user = {
    id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'ana@example.test',
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
    factors: [{ id: 'factor-1', friendly_name: 'Mi teléfono', factor_type: 'totp', status: 'verified', created_at: '2026-12-20T12:00:00Z', updated_at: '2026-12-20T12:00:00Z' }],
  }
  const session = (aal: string) => ({
    access_token: tokenFor(aal), refresh_token: `refresh-${aal}`, token_type: 'bearer', expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600, user,
  })
  const levelOf = (authorization?: string): string => authorization === `Bearer ${stored.access_token}` ? 'aal2' : 'aal1'
  const stored = session('aal2')

  // Sesión ya iniciada y con el código escrito.
  await page.addInitScript(value => {
    if (!localStorage.getItem('sb-example-auth-token')) localStorage.setItem('sb-example-auth-token', value)
  }, JSON.stringify(stored))

  await page.route('https://example.supabase.co/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

    if (url.pathname === '/auth/v1/token') {
      const { password } = request.postDataJSON() as { password: string }
      return password === state.password
        ? reply(session('aal1'))
        : reply({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
    }
    if (url.pathname === '/auth/v1/user' && request.method() === 'PUT') {
      const { password } = request.postDataJSON() as { password: string }
      if (password === state.password) {
        return reply({ code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }, 422)
      }
      state.password = password
      state.updatedWith.push(levelOf(request.headers().authorization))
      return reply(user)
    }
    if (url.pathname === '/auth/v1/user') return reply(user)
    if (url.pathname === '/auth/v1/logout') {
      const scope = url.searchParams.get('scope') ?? 'global'
      state.logouts.push(`${scope}:${levelOf(request.headers().authorization)}`)
      if (scope === 'others' && othersFail) return reply({ code: 500, msg: 'error' }, 500)
      return route.fulfill({ status: 204, headers })
    }
    const single = request.headers().accept?.includes('vnd.pgrst.object')
    if (url.pathname === '/rest/v1/partner' && single) {
      return reply({ id: 'partner-1', user_id: USER_ID, name: 'Ana', email: 'ana@example.test', active: true })
    }
    return single ? reply({ code: 'PGRST116', message: 'no rows' }, 406) : reply([])
  })
  return state
}

const openForm = async (page: Page) => {
  await page.goto('/admin/profile', { waitUntil: 'networkidle' })
  const section = page.getByRole('region', { name: 'Contraseña', exact: true })
  await section.getByRole('button', { name: 'Cambiar contraseña' }).click()
  const submit = async (current: string, next: string, confirmation = next): Promise<void> => {
    await section.locator('#current-password').fill(current)
    await section.locator('#profile-new-password').fill(next)
    await section.locator('#profile-confirm-password').fill(confirmation)
    await section.getByRole('button', { name: 'Guardar contraseña' }).click()
  }
  return { section, submit }
}

test.describe('Cambiar la contraseña desde el perfil', () => {
  test('comprueba la actual, la cambia y conserva la sesión con su código', async ({ page, pageErrors }) => {
    const state = await mockSupabase(page)
    const { section, submit } = await openForm(page)

    await submit('clave-actual', 'corta')
    await expect(section.getByRole('alert')).toContainText('al menos 8 caracteres')
    await submit('clave-actual', 'clave-nueva-1', 'clave-nueva-2')
    await expect(section.getByRole('alert')).toContainText('no coinciden')
    await submit('equivocada', 'clave-nueva-1')
    await expect(section.getByRole('alert')).toContainText('La contraseña actual no es correcta')
    await submit('clave-actual', 'clave-actual')
    await expect(section.getByRole('alert')).toContainText('distinta de la actual')
    expect(state.updatedWith).toEqual([])

    await submit('clave-actual', 'clave-nueva-1')
    await expect(section.getByRole('status')).toContainText('Cerramos tu sesión en los demás dispositivos')
    await expect(section.locator('#current-password')).toHaveCount(0)
    expect(state.password).toBe('clave-nueva-1')
    // El cambio usa la sesión con código; la de comprobación solo se cierra a sí misma.
    expect(state.updatedWith).toEqual(['aal2'])
    expect(state.logouts).toEqual(['local:aal1', 'local:aal1', 'others:aal2'])

    await page.reload({ waitUntil: 'networkidle' })
    await expect(page.getByRole('heading', { name: 'Contraseña', exact: true })).toBeVisible()
    await expect(page.locator('#mfa-code')).toHaveCount(0)
    expect(pageErrors).toEqual([])
  })

  test('avisa si la contraseña cambió pero no se cerraron las otras sesiones', async ({ page }) => {
    await mockSupabase(page, { othersFail: true })
    const { section, submit } = await openForm(page)
    await submit('clave-actual', 'clave-nueva-1')
    await expect(section.getByRole('status')).toContainText('no pudimos cerrar tu sesión en los demás dispositivos')
  })
})
