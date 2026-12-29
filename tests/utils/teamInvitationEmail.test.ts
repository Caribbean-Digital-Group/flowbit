import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NOTIFICATION_EVENT_KEYS, NOTIFICATION_EVENT_LABELS } from '../../app/utils/notifications'
import {
  buildInvitationUrl,
  buildTeamInvitationEmail,
  parseTeamInvitationPayload,
  TEAM_INVITATION_EVENT
} from '../../app/utils/teamInvitationEmail'

const input = {
  payload: { role: 'Miembro', inviter: 'Ana <b>', hasAccount: false },
  recipient: 'luis@example.test',
  companyName: 'Acme & Co',
  baseUrl: 'https://flowbit.test/'
}

describe('parseTeamInvitationPayload', () => {
  it('lee lo que guarda la base', () => {
    expect(parseTeamInvitationPayload({ invitation: { role: 'admin', inviter: ' Ana ', has_account: true } }))
      .toEqual({ role: 'Administrador', inviter: 'Ana', hasAccount: true })
    expect(parseTeamInvitationPayload({ invitation: { role: 'member' } }))
      .toEqual({ role: 'Miembro', inviter: null, hasAccount: false })
  })

  it('rechaza formas que no conoce', () => {
    for (const bad of [null, undefined, 'x', {}, { invitation: null }, { invitation: { role: 'root' } }]) {
      expect(parseTeamInvitationPayload(bad)).toBeNull()
    }
  })
})

describe('buildTeamInvitationEmail', () => {
  it('sin cuenta abre el registro y conserva el destino', () => {
    const { subject, text, html } = buildTeamInvitationEmail(input)
    expect(subject).toBe('Te invitaron al equipo de Acme & Co en Flowbit')
    expect(text).toContain('Crear cuenta y ver invitación: https://flowbit.test/?registro=1&redirect=/admin/invitations')
    expect(text).toContain('Regístrate con luis@example.test')
    expect(text).toContain('Rol: Miembro')
    expect(html).toContain('Ana &lt;b&gt;')
    expect(html).not.toContain('Ana <b>')
  })

  it('con cuenta va directo a las invitaciones', () => {
    const { text } = buildTeamInvitationEmail({ ...input, payload: { ...input.payload, hasAccount: true } })
    expect(text).toContain('Ver invitación: https://flowbit.test/admin/invitations')
    expect(text).toContain('Inicia sesión con luis@example.test')
  })

  it('el asunto no admite saltos de línea', () => {
    expect(buildTeamInvitationEmail({ ...input, companyName: 'Acme\r\nBcc: x@y.com' }).subject).not.toMatch(/[\r\n]/)
  })

  it('el enlace no lleva datos de la invitación', () => {
    expect(buildInvitationUrl('https://f.test', true)).toBe('https://f.test/admin/invitations')
  })
})

describe('evento de la cola', () => {
  it('existe en la migración y tiene etiqueta, pero no es un aviso que se active', () => {
    const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261229120000_team_invitation_email.sql'), 'utf8')
    expect(sql).toContain(`'${TEAM_INVITATION_EVENT}', 'test'`)
    expect(NOTIFICATION_EVENT_LABELS[TEAM_INVITATION_EVENT]).toBeTruthy()
    expect(NOTIFICATION_EVENT_KEYS as string[]).not.toContain(TEAM_INVITATION_EVENT)
  })
})
