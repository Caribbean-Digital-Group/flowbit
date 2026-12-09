/**
 * Función programada de Netlify — despacho de avisos por correo (TRY-35).
 *
 * Los triggers de la base dejan los avisos en `notification_outbox`; esta
 * función llama cada 5 minutos a `/api/notifications/dispatch` del propio
 * sitio, que los envía por el servidor de Flowbit o el SMTP de cada empresa.
 *
 * Requiere `NOTIFICATIONS_DISPATCH_TOKEN` (el mismo valor en el sitio y aquí:
 * es una sola variable de Netlify). Sin token, el endpoint rechaza la llamada
 * y los avisos se quedan en cola sin perderse.
 *
 * Horario declarado aquí mismo (Functions v2). Zona horaria del cron: UTC.
 */

const TIMEOUT_MS = 25_000

export default async () => {
  const siteUrl = (process.env.URL || process.env.NUXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
  const token = process.env.NOTIFICATIONS_DISPATCH_TOKEN

  if (!siteUrl || !token) {
    console.error('Despacho de avisos omitido: faltan URL del sitio o NOTIFICATIONS_DISPATCH_TOKEN')
    return new Response(JSON.stringify({ status: 'not_configured' }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(`${siteUrl}/api/notifications/dispatch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}',
      signal: controller.signal
    })
    const body = await response.text()
    if (!response.ok) {
      console.error(`Despacho de avisos falló: HTTP ${response.status}: ${body.slice(0, 300)}`)
      return new Response(JSON.stringify({ status: 'failed' }), {
        status: 500,
        headers: { 'content-type': 'application/json' }
      })
    }
    return new Response(body, { headers: { 'content-type': 'application/json' } })
  } catch (error) {
    console.error('Despacho de avisos falló:', error)
    return new Response(JSON.stringify({ status: 'failed' }), {
      status: 500,
      headers: { 'content-type': 'application/json' }
    })
  } finally {
    clearTimeout(timer)
  }
}

export const config = { schedule: '*/5 * * * *' }
