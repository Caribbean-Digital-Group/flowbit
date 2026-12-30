/**
 * Correo de una invitación al equipo (TRY-141) — parte pura, compartida por el
 * servidor (`/api/notifications/dispatch`) y las pruebas. Lo encola
 * `queue_team_invitation_email`. El enlace no da acceso: la invitación solo la ve
 * y la acepta la cuenta con ese correo verificado. Ver `docs/notifications.md`.
 */

import { buildCompanyEmail, type CompanyEmailBrand } from './companyEmail'
import type { NotificationEmail } from './notifications'

/** Evento de la cola. No aparece en el catálogo de avisos: lo dispara quien invita. */
export const TEAM_INVITATION_EVENT = 'team_invitation'

/** Mismos nombres que muestra `/admin/team`. */
const INVITATION_ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  admin: 'Administrador',
  member: 'Miembro',
  viewer: 'Lector',
  guest: 'Invitado'
}

/** Lo que guarda `queue_team_invitation_email` en `notification_outbox.payload`. */
export interface TeamInvitationPayload {
  role: string
  inviter: string | null
  hasAccount: boolean
}

/** Lee el JSON de la base sin confiar en su forma. */
export const parseTeamInvitationPayload = (value: unknown): TeamInvitationPayload | null => {
  const invitation = (value as { invitation?: Record<string, unknown> } | null)?.invitation
  if (!invitation || typeof invitation !== 'object') return null
  const role = INVITATION_ROLE_LABELS[String(invitation.role)]
  if (!role) return null
  const inviter = typeof invitation.inviter === 'string' ? invitation.inviter.trim() : ''
  return { role, inviter: inviter || null, hasAccount: invitation.has_account === true }
}

/** Con cuenta va directo a las invitaciones; sin cuenta abre el registro y conserva el destino. */
export const buildInvitationUrl = (baseUrl: string, hasAccount: boolean): string => {
  const base = baseUrl.replace(/\/+$/, '')
  return hasAccount ? `${base}/admin/invitations` : `${base}/?registro=1&redirect=/admin/invitations`
}

export interface TeamInvitationEmailInput extends CompanyEmailBrand {
  payload: TeamInvitationPayload
  recipient: string
  baseUrl: string
}

export const buildTeamInvitationEmail = (input: TeamInvitationEmailInput): NotificationEmail => {
  const { payload, companyName, recipient } = input
  return buildCompanyEmail({
    companyName,
    logoUrl: input.logoUrl,
    primaryColor: input.primaryColor,
    subject: `Te invitaron al equipo de ${companyName} en Flowbit`,
    preview: `Rol: ${payload.role}`,
    greeting: 'Hola:',
    message: `${payload.inviter ?? 'El equipo'} te invitó a trabajar en ${companyName} con Flowbit, el sistema donde llevan su operación.`,
    details: [
      { label: 'Empresa', value: companyName },
      { label: 'Rol', value: payload.role },
      { label: 'Tu correo de acceso', value: recipient }
    ],
    cta: { label: payload.hasAccount ? 'Ver invitación' : 'Crear cuenta y ver invitación', link: buildInvitationUrl(input.baseUrl, payload.hasAccount) },
    help: payload.hasAccount
      ? `Inicia sesión con ${recipient} y acepta o rechaza la invitación.`
      : `Regístrate con ${recipient} y confirma el correo: la invitación te espera en «Invitaciones». Con otro correo no aparece.`,
    footer: `${companyName} te envió este correo con Flowbit. Si no esperabas una invitación, puedes ignorarlo: nadie obtiene acceso sin aceptarla.`
  })
}
