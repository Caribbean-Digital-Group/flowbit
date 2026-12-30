/**
 * Plantilla de los correos que una empresa manda a otra persona: la cotización
 * para el cliente (`quoteEmail.ts`) y la invitación al equipo
 * (`teamInvitationEmail.ts`). Habla la empresa, no Bit. Los avisos internos usan
 * la de `notifications.ts`. Documentado en `docs/notifications.md`.
 */

import { escapeHtml, safeImageUrl } from './html'
import type { NotificationEmail } from './notifications'

/** Marca de la empresa, como la entrega `claim_notification_batch`. */
export interface CompanyEmailBrand {
  companyName: string
  logoUrl?: string | null
  primaryColor?: string | null
}

export interface CompanyEmailContent extends CompanyEmailBrand {
  subject: string
  /** Texto que el cliente de correo muestra junto al asunto. */
  preview: string
  greeting: string
  message: string
  details: { label: string, value: string }[]
  cta: { label: string, link: string }
  help: string
  footer: string
}

const EMAIL_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

/** Asunto, HTML y texto plano. Tablas y estilos en línea, como los avisos internos. */
export const buildCompanyEmail = (input: CompanyEmailContent): NotificationEmail => {
  const { companyName, greeting, message, details, cta, help, footer } = input
  const color = input.primaryColor && /^#[0-9a-f]{6}$/i.test(input.primaryColor) ? input.primaryColor : '#6366f1'
  const subject = input.subject.replace(/\s+/g, ' ').slice(0, 200)
  // Los clientes de correo no muestran imágenes `data:`; solo se usa un logo con URL https.
  const logo = input.logoUrl && /^https:\/\//i.test(input.logoUrl.trim()) ? safeImageUrl(input.logoUrl) : ''

  const detailRows = details.map((d, i) => `
            <tr>
              <td style="padding:10px 16px;${i ? 'border-top:1px solid #e2e8f0;' : ''}color:#64748b;font-size:13px;width:42%;">${escapeHtml(d.label)}</td>
              <td style="padding:10px 16px;${i ? 'border-top:1px solid #e2e8f0;' : ''}color:#1e293b;font-size:14px;font-weight:600;">${escapeHtml(d.value)}</td>
            </tr>`).join('')

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:${EMAIL_FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preview)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;">
        <tr><td style="background:#ffffff;border-top:6px solid ${color};border-radius:16px;padding:28px;">
          ${logo ? `<img src="${logo}" height="44" alt="" style="display:block;height:44px;max-width:220px;border:0;margin-bottom:12px;">` : ''}
          <div style="font-size:17px;font-weight:700;color:#1e293b;">${escapeHtml(companyName)}</div>
          <p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
          <p style="margin:10px 0 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;border-collapse:separate;">${detailRows}
          </table>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="border-radius:12px;background:${color};">
            <a href="${escapeHtml(cta.link)}" style="display:inline-block;padding:13px 26px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:12px;">${escapeHtml(cta.label)}</a>
          </td></tr></table>
          <p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(help)}</p>
          <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#94a3b8;word-break:break-all;">Si el botón no funciona, copia este enlace: ${escapeHtml(cta.link)}</p>
        </td></tr>
        <tr><td style="padding:18px 28px 0;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;">${escapeHtml(footer)}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const text = [
    companyName,
    '',
    greeting,
    '',
    message,
    '',
    ...details.map(d => `${d.label}: ${d.value}`),
    '',
    `${cta.label}: ${cta.link}`,
    '',
    help,
    '',
    footer
  ].join('\n')

  return { subject, html, text }
}
