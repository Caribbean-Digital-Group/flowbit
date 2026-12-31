// Sesión de prueba de Flowbit: inicia sesión con una cuenta de .env.test.local y deja en uso la empresa de pruebas.
// Las instrucciones para el agente están en .claude/commands/prueba-sesion.md.
// Uso, desde la raíz del repo: node --env-file=.env.test.local <script que importa este archivo>
// Nunca imprimas process.env.E2E_*: son credenciales.
import { chromium } from '@playwright/test'

const REQUIRED = ['E2E_BASE_URL', 'E2E_OWNER_EMAIL', 'E2E_OWNER_PASSWORD', 'E2E_MEMBER_EMAIL', 'E2E_MEMBER_PASSWORD']
const missing = REQUIRED.filter(k => !process.env[k])
if (missing.length) throw new Error(`Faltan variables en .env.test.local: ${missing.join(', ')}`)

export const BASE_URL = process.env.E2E_BASE_URL.replace(/\/$/, '')
const SELECTED_KEY = 'flowbit:selected-company-id'

/** Abre un contexto nuevo e inicia sesión. role: 'owner' | 'member'. */
export async function signIn(browser, role) {
  const prefix = role === 'owner' ? 'E2E_OWNER' : 'E2E_MEMBER'
  const context = await browser.newContext({ locale: 'es-MX', timezoneId: 'America/Mexico_City' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e.message)))
  let memberships = []
  page.on('response', async res => {
    if (res.url().includes('/rpc/get_partner_companies') && res.ok()) {
      try { memberships = await res.json() } catch { /* sin cuerpo */ }
    }
  })
  await page.goto(BASE_URL + '/', { waitUntil: 'networkidle' })
  await page.locator('#email').fill(process.env[`${prefix}_EMAIL`])
  await page.locator('#password').fill(process.env[`${prefix}_PASSWORD`])
  await page.locator('#password').press('Enter')
  await page.waitForURL(/\/admin/, { timeout: 30000 })
  await page.waitForLoadState('networkidle')
  return { context, page, errors, memberships }
}

/** Empresa de pruebas: en la que la cuenta owner es owner y la cuenta member es member. */
export function findTestCompanyId(ownerMemberships, memberMemberships) {
  if (process.env.E2E_COMPANY_ID) return process.env.E2E_COMPANY_ID
  const owned = new Set(ownerMemberships.filter(m => m.role === 'owner').map(m => m.company_id))
  const shared = memberMemberships.filter(m => m.role !== 'owner' && owned.has(m.company_id))
  if (shared.length !== 1) throw new Error(`Se esperaba una sola empresa compartida y hay ${shared.length}; define E2E_COMPANY_ID`)
  return shared[0].company_id
}

/** Deja la empresa en uso y recarga. */
export async function useCompany(page, companyId) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [SELECTED_KEY, companyId])
  await page.goto(BASE_URL + '/admin', { waitUntil: 'networkidle' })
  const selected = await page.evaluate(k => localStorage.getItem(k), SELECTED_KEY)
  if (selected !== companyId) throw new Error('La empresa de pruebas no quedó en uso; no continúes')
}

/** Abre las dos sesiones ya paradas en la empresa de pruebas. */
export async function openTestSessions() {
  const browser = await chromium.launch()
  const owner = await signIn(browser, 'owner')
  const member = await signIn(browser, 'member')
  const companyId = findTestCompanyId(owner.memberships, member.memberships)
  await useCompany(owner.page, companyId)
  await useCompany(member.page, companyId)
  return { browser, owner, member, companyId }
}
