import { sanitizeRedirect } from '~/utils/authRedirect'

/**
 * Guard central del panel: toda ruta bajo `/admin` y la vista de juego `/valle-bit` exigen sesión.
 * Sin sesión redirige a `/` conservando el destino en `?redirect=`.
 * La sesión de Supabase vive en el navegador, por eso solo corre en cliente.
 * El layout `admin` mantiene su validación como respaldo.
 */
const PRIVATE_ROOTS = ['/admin', '/valle-bit']

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const isPrivate = PRIVATE_ROOTS.some(root => to.path === root || to.path.startsWith(`${root}/`))
  if (!isPrivate) return

  const authStore = useAuthStore()
  if (!authStore.isAuthenticated) {
    await authStore.loadSession()
  }
  if (authStore.isAuthenticated) {
    // Enlaces de los avisos por correo (TRY-35): `?company=<id>` abre el registro
    // en su empresa. selectCompany ignora ids de empresas ajenas a la persona.
    const company = to.query.company
    if (typeof company === 'string' && company && company !== authStore.selectedCompanyId) {
      authStore.selectCompany(company)
    }
    return
  }

  return navigateTo({ path: '/', query: { redirect: sanitizeRedirect(to.fullPath) } })
})
