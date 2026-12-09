/**
 * Notificaciones por correo (TRY-35) — parte pura, compartida por el panel
 * (`/admin/notifications`) y el servidor (`/api/notifications/*`).
 *
 * Aquí viven el catálogo de eventos, los servidores SMTP sugeridos, la
 * validación de correos y la plantilla HTML/texto de cada aviso. Los eventos
 * los encolan triggers en la base (`notification_outbox`); el servidor solo
 * arma el correo con el `payload` guardado y lo envía.
 *
 * Al agregar un evento: súmalo a `NOTIFICATION_EVENTS`, a los CHECK de
 * `notification_settings.enabled_events` y `notification_outbox.event_type`
 * (migración nueva) y crea su trigger. Documentado en `docs/notifications.md`.
 */

import { escapeHtml } from './html'

export type NotificationEventType =
  | 'payment_received'
  | 'payment_sent'
  | 'approval_submitted'
  | 'approval_decided'
  | 'expense_created'
  | 'expense_paid'

export type NotificationOutboxEvent = NotificationEventType | 'test'

export type NotificationEventGroup = 'payments' | 'approvals' | 'expenses'

export interface NotificationEventDefinition {
  key: NotificationEventType
  group: NotificationEventGroup
  label: string
  description: string
}

export const NOTIFICATION_EVENT_GROUP_LABELS: Record<NotificationEventGroup, string> = {
  payments: 'Pagos',
  approvals: 'Aprobaciones',
  expenses: 'Gastos'
}

export const NOTIFICATION_EVENTS: NotificationEventDefinition[] = [
  {
    key: 'payment_received',
    group: 'payments',
    label: 'Cobro recibido',
    description: 'Cuando se registra un cobro o abono de un cliente en una orden de venta (incluye pagos con tarjeta de la tienda en línea; no incluye tickets del punto de venta).'
  },
  {
    key: 'payment_sent',
    group: 'payments',
    label: 'Pago a proveedor',
    description: 'Cuando se registra un pago en una orden de compra.'
  },
  {
    key: 'approval_submitted',
    group: 'approvals',
    label: 'Solicitud de aprobación enviada',
    description: 'Cuando alguien envía una solicitud para aprobación.'
  },
  {
    key: 'approval_decided',
    group: 'approvals',
    label: 'Solicitud aprobada o rechazada',
    description: 'Cuando una solicitud se resuelve.'
  },
  {
    key: 'expense_created',
    group: 'expenses',
    label: 'Gasto registrado',
    description: 'Cuando se da de alta un gasto de operación.'
  },
  {
    key: 'expense_paid',
    group: 'expenses',
    label: 'Gasto pagado',
    description: 'Cuando un gasto existente cambia a estado «Pagado».'
  }
]

export const NOTIFICATION_EVENT_KEYS: NotificationEventType[] = NOTIFICATION_EVENTS.map(e => e.key)

/** Eventos activos al crear la configuración (mismo valor que el DEFAULT de la tabla). */
export const DEFAULT_ENABLED_EVENTS: NotificationEventType[] = [
  'payment_received',
  'approval_submitted',
  'approval_decided',
  'expense_created'
]

export const isNotificationEventType = (value: string): value is NotificationEventType =>
  (NOTIFICATION_EVENT_KEYS as string[]).includes(value)

export const NOTIFICATION_EVENT_LABELS: Record<NotificationOutboxEvent, string> = {
  ...Object.fromEntries(NOTIFICATION_EVENTS.map(e => [e.key, e.label])) as Record<NotificationEventType, string>,
  test: 'Correo de prueba'
}

// ─── Envío ──────────────────────────────────────────────────────────────────

export type NotificationDeliveryMode = 'platform' | 'smtp'
export type SmtpSecurity = 'ssl' | 'starttls' | 'none'
export type NotificationOutboxStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'

export const SMTP_SECURITY_LABELS: Record<SmtpSecurity, string> = {
  starttls: 'STARTTLS (normalmente puerto 587)',
  ssl: 'SSL/TLS (normalmente puerto 465)',
  none: 'Sin cifrado (no recomendado)'
}

export const NOTIFICATION_STATUS_LABELS: Record<NotificationOutboxStatus, string> = {
  pending: 'En cola',
  sending: 'Enviando',
  sent: 'Enviado',
  failed: 'Falló',
  skipped: 'Omitido'
}

export const NOTIFICATION_STATUS_VARIANTS: Record<NotificationOutboxStatus, 'primary' | 'success' | 'warning' | 'danger'> = {
  pending: 'primary',
  sending: 'primary',
  sent: 'success',
  failed: 'danger',
  skipped: 'warning'
}

export interface SmtpPreset {
  key: string
  label: string
  host: string
  port: number
  security: SmtpSecurity
  /** Qué va en «Usuario» y «Contraseña» para este proveedor. */
  help: string
}

/** Servidores conocidos: el usuario elige uno y solo escribe su cuenta. */
export const SMTP_PRESETS: SmtpPreset[] = [
  {
    key: 'gmail',
    label: 'Gmail / Google Workspace',
    host: 'smtp.gmail.com',
    port: 587,
    security: 'starttls',
    help: 'Usuario: tu correo completo. Contraseña: una «contraseña de aplicación» (Cuenta de Google → Seguridad → Verificación en dos pasos → Contraseñas de aplicaciones). La contraseña normal no funciona.'
  },
  {
    key: 'outlook',
    label: 'Microsoft 365 / Outlook',
    host: 'smtp.office365.com',
    port: 587,
    security: 'starttls',
    help: 'Usuario: tu correo completo. El administrador de Microsoft 365 debe tener habilitado «SMTP autenticado» para el buzón.'
  },
  {
    key: 'zoho',
    label: 'Zoho Mail',
    host: 'smtp.zoho.com',
    port: 465,
    security: 'ssl',
    help: 'Usuario: tu correo completo. Si usas verificación en dos pasos, genera una contraseña de aplicación en Zoho.'
  },
  {
    key: 'brevo',
    label: 'Brevo',
    host: 'smtp-relay.brevo.com',
    port: 587,
    security: 'starttls',
    help: 'Usuario y contraseña: los de «SMTP & API → SMTP» en tu cuenta de Brevo (la contraseña es la clave SMTP, no la de tu cuenta).'
  },
  {
    key: 'resend',
    label: 'Resend',
    host: 'smtp.resend.com',
    port: 465,
    security: 'ssl',
    help: 'Usuario: resend. Contraseña: tu API key de Resend. El remitente debe ser de un dominio verificado en Resend.'
  }
]

/**
 * Puertos SMTP permitidos para servidores propios. Acotarlos evita que el
 * servidor de Flowbit sirva para sondear otros servicios desde dentro.
 */
export const SMTP_ALLOWED_PORTS: number[] = [25, 465, 587, 2465, 2525, 2587]

// ─── Validación ─────────────────────────────────────────────────────────────

const EMAIL_PATTERN = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]{2,}$/

export const isValidEmail = (value: string): boolean =>
  value.length <= 254 && EMAIL_PATTERN.test(value.trim())

export const MAX_NOTIFICATION_RECIPIENTS = 10

/** Separa una lista escrita a mano (comas, punto y coma o saltos de línea). Sin duplicados. */
export const parseEmailList = (text: string): { emails: string[]; invalid: string[] } => {
  const seen = new Set<string>()
  const emails: string[] = []
  const invalid: string[] = []
  for (const raw of text.split(/[\s,;]+/)) {
    const value = raw.trim().toLowerCase()
    if (!value || seen.has(value)) continue
    seen.add(value)
    if (isValidEmail(value)) emails.push(value)
    else invalid.push(raw.trim())
  }
  return { emails, invalid }
}

export interface SmtpFormInput {
  host: string
  port: number | null
  security: SmtpSecurity
  username: string
  fromEmail: string
  replyTo: string
}

/** Errores en español del formulario de SMTP propio; vacío = válido. */
export const validateSmtpForm = (input: SmtpFormInput): string[] => {
  const errors: string[] = []
  const host = input.host.trim()
  if (!host) errors.push('Escribe el servidor SMTP.')
  else if (!/^[a-z0-9.-]+$/i.test(host)) errors.push('El servidor SMTP solo puede tener letras, números, puntos y guiones.')
  if (!input.port || !SMTP_ALLOWED_PORTS.includes(input.port)) {
    errors.push(`El puerto debe ser uno de los de correo: ${SMTP_ALLOWED_PORTS.join(', ')}.`)
  }
  if (!input.fromEmail.trim()) errors.push('Escribe el correo remitente.')
  else if (!isValidEmail(input.fromEmail)) errors.push('El correo remitente no es válido.')
  if (input.replyTo.trim() && !isValidEmail(input.replyTo)) errors.push('El correo de respuesta no es válido.')
  return errors
}

// ─── Plantilla del correo ───────────────────────────────────────────────────

export interface NotificationDetail {
  label: string
  value: string
}

/** `payload` que guardan los triggers en `notification_outbox`. */
export interface NotificationPayload {
  headline: string
  amount: number | null
  currency: string | null
  details: NotificationDetail[]
  path: string | null
}

/** Lee el JSON de la base sin confiar en su forma. */
export const parseNotificationPayload = (value: unknown): NotificationPayload => {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const amount = typeof obj.amount === 'number'
    ? obj.amount
    : typeof obj.amount === 'string' && obj.amount.trim() !== '' && Number.isFinite(Number(obj.amount))
      ? Number(obj.amount)
      : null
  const details = Array.isArray(obj.details)
    ? obj.details.flatMap((d): NotificationDetail[] => {
        if (!d || typeof d !== 'object') return []
        const { label, value: v } = d as Record<string, unknown>
        if (typeof label !== 'string' || (typeof v !== 'string' && typeof v !== 'number')) return []
        return [{ label, value: String(v) }]
      })
    : []
  const path = typeof obj.path === 'string' && obj.path.startsWith('/') && !obj.path.startsWith('//') ? obj.path : null
  return {
    headline: typeof obj.headline === 'string' && obj.headline.trim() ? obj.headline.trim() : 'Aviso de Flowbit',
    amount,
    currency: typeof obj.currency === 'string' && /^[A-Z]{3}$/.test(obj.currency) ? obj.currency : null,
    details,
    path
  }
}

export const formatNotificationAmount = (amount: number, currency: string | null): string => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency ?? 'MXN' }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency ?? ''}`.trim()
  }
}

/**
 * Enlace al registro. Lleva `?company=` para que el panel cambie a la empresa
 * correcta si la persona tiene varias (lo lee `admin-guard.global.ts`).
 */
export const buildRecordUrl = (baseUrl: string, path: string | null, companyId: string): string | null => {
  const base = baseUrl.replace(/\/+$/, '')
  if (!base || !path) return null
  const url = new URL(`${base}${path}`)
  url.searchParams.set('company', companyId)
  return url.toString()
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export interface NotificationEmailInput {
  eventType: NotificationOutboxEvent
  payload: NotificationPayload
  companyId: string
  companyName: string
  primaryColor?: string | null
  /** URL pública de la plataforma (NUXT_PUBLIC_SITE_URL). */
  baseUrl: string
}

export interface NotificationEmail {
  subject: string
  html: string
  text: string
}

/** Arma asunto, HTML (tablas + estilos en línea, compatible con clientes de correo) y texto plano. */
export const buildNotificationEmail = (input: NotificationEmailInput): NotificationEmail => {
  const { payload, companyName } = input
  const color = input.primaryColor && HEX_COLOR.test(input.primaryColor) ? input.primaryColor : '#6366f1'
  const eventLabel = NOTIFICATION_EVENT_LABELS[input.eventType] ?? 'Aviso'
  const link = buildRecordUrl(input.baseUrl, payload.path, input.companyId)
  const amountText = payload.amount !== null ? formatNotificationAmount(payload.amount, payload.currency) : null
  const settingsUrl = buildRecordUrl(input.baseUrl, '/admin/notifications', input.companyId)

  const subject = `[${companyName}] ${payload.headline}`.slice(0, 200)

  const detailRows = payload.details.map(d => `
            <tr>
              <td style="padding:8px 0;color:#64748b;font-size:14px;width:40%;vertical-align:top;">${escapeHtml(d.label)}</td>
              <td style="padding:8px 0;color:#1e293b;font-size:14px;font-weight:600;vertical-align:top;">${escapeHtml(d.value)}</td>
            </tr>`).join('')

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:${color};padding:20px 28px;color:#ffffff;">
          <div style="font-size:13px;opacity:.85;">${escapeHtml(companyName)}</div>
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;margin-top:4px;opacity:.85;">${escapeHtml(eventLabel)}</div>
        </td></tr>
        <tr><td style="padding:28px;">
          <h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#1e293b;">${escapeHtml(payload.headline)}</h1>
          ${amountText ? `<div style="font-size:28px;font-weight:700;color:#1e293b;margin:12px 0 4px;">${escapeHtml(amountText)}</div>` : ''}
          ${detailRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-top:1px solid #e2e8f0;">${detailRows}
          </table>` : ''}
          ${link ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="border-radius:12px;background:${color};">
            <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">Ver en Flowbit</a>
          </td></tr></table>
          <p style="margin:12px 0 0;font-size:12px;color:#94a3b8;word-break:break-all;">Si el botón no funciona, copia este enlace: ${escapeHtml(link)}</p>` : ''}
        </td></tr>
        <tr><td style="padding:16px 28px;background:#f8fafc;color:#94a3b8;font-size:12px;line-height:1.5;">
          Recibes este correo porque ${escapeHtml(companyName)} activó los avisos por correo en Flowbit.
          ${settingsUrl ? `Puedes cambiarlos en <a href="${escapeHtml(settingsUrl)}" style="color:#64748b;">Notificaciones</a>.` : ''}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const textLines = [
    `${companyName} — ${eventLabel}`,
    '',
    payload.headline,
    ...(amountText ? [amountText] : []),
    '',
    ...payload.details.map(d => `${d.label}: ${d.value}`),
    ...(link ? ['', `Ver en Flowbit: ${link}`] : []),
    '',
    `Recibes este correo porque ${companyName} activó los avisos por correo en Flowbit.`
  ]

  return { subject, html, text: textLines.join('\n') }
}

// ─── Formulario del panel ───────────────────────────────────────────────────

export interface NotificationSettingsForm {
  enabled: boolean
  /** Texto libre: correos separados por coma o salto de línea. Vacío = correo de la empresa. */
  recipientsText: string
  events: NotificationEventType[]
  deliveryMode: NotificationDeliveryMode
  smtpHost: string
  smtpPort: number | null
  smtpSecurity: SmtpSecurity
  smtpUsername: string
  smtpFromEmail: string
  smtpFromName: string
  replyTo: string
}

export const createEmptyNotificationSettingsForm = (): NotificationSettingsForm => ({
  enabled: false,
  recipientsText: '',
  events: [...DEFAULT_ENABLED_EVENTS],
  deliveryMode: 'platform',
  smtpHost: '',
  smtpPort: 587,
  smtpSecurity: 'starttls',
  smtpUsername: '',
  smtpFromEmail: '',
  smtpFromName: '',
  replyTo: ''
})

/** Columnas de `notification_settings` que maneja el formulario. */
export interface NotificationSettingsColumns {
  enabled: boolean
  recipient_emails: string[]
  enabled_events: string[]
  delivery_mode: string
  smtp_host: string | null
  smtp_port: number | null
  smtp_security: string
  smtp_username: string | null
  smtp_from_email: string | null
  smtp_from_name: string | null
  reply_to: string | null
}

const isSecurity = (value: string): value is SmtpSecurity => value === 'ssl' || value === 'starttls' || value === 'none'

export const settingsRowToForm = (row: NotificationSettingsColumns | null): NotificationSettingsForm => {
  if (!row) return createEmptyNotificationSettingsForm()
  return {
    enabled: row.enabled,
    recipientsText: row.recipient_emails.join(', '),
    events: row.enabled_events.filter(isNotificationEventType),
    deliveryMode: row.delivery_mode === 'smtp' ? 'smtp' : 'platform',
    smtpHost: row.smtp_host ?? '',
    smtpPort: row.smtp_port,
    smtpSecurity: isSecurity(row.smtp_security) ? row.smtp_security : 'starttls',
    smtpUsername: row.smtp_username ?? '',
    smtpFromEmail: row.smtp_from_email ?? '',
    smtpFromName: row.smtp_from_name ?? '',
    replyTo: row.reply_to ?? ''
  }
}

const orNull = (value: string): string | null => value.trim() || null

/**
 * Valida el formulario y lo convierte en columnas. Devuelve los errores en
 * español; con errores, `columns` es `null`. Los datos de SMTP se conservan
 * aunque se elija el servidor de Flowbit, para no perderlos al alternar.
 */
export const formToSettingsColumns = (
  form: NotificationSettingsForm
): { columns: NotificationSettingsColumns | null; errors: string[] } => {
  const errors: string[] = []
  const { emails, invalid } = parseEmailList(form.recipientsText)
  if (invalid.length) errors.push(`Correos no válidos: ${invalid.join(', ')}.`)
  if (emails.length > MAX_NOTIFICATION_RECIPIENTS) {
    errors.push(`Máximo ${MAX_NOTIFICATION_RECIPIENTS} destinatarios.`)
  }
  if (form.enabled && form.events.length === 0) errors.push('Elige al menos un evento para avisar.')
  if (form.deliveryMode === 'smtp') {
    errors.push(...validateSmtpForm({
      host: form.smtpHost,
      port: form.smtpPort,
      security: form.smtpSecurity,
      username: form.smtpUsername,
      fromEmail: form.smtpFromEmail,
      replyTo: form.replyTo
    }))
  } else if (form.replyTo.trim() && !isValidEmail(form.replyTo)) {
    errors.push('El correo de respuesta no es válido.')
  }
  if (errors.length) return { columns: null, errors }

  return {
    errors,
    columns: {
      enabled: form.enabled,
      recipient_emails: emails,
      enabled_events: NOTIFICATION_EVENT_KEYS.filter(k => form.events.includes(k)),
      delivery_mode: form.deliveryMode,
      smtp_host: orNull(form.smtpHost)?.toLowerCase() ?? null,
      smtp_port: form.smtpPort,
      smtp_security: form.smtpSecurity,
      smtp_username: orNull(form.smtpUsername),
      smtp_from_email: orNull(form.smtpFromEmail)?.toLowerCase() ?? null,
      smtp_from_name: orNull(form.smtpFromName),
      reply_to: orNull(form.replyTo)?.toLowerCase() ?? null
    }
  }
}
