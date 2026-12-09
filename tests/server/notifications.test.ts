import { describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, isUsableEncryptionKey } from '../../server/utils/secretBox'
import {
  classifySendError,
  isBlockedSmtpHost,
  isPrivateAddress,
  readPlatformSmtpConfig,
  resolveDeliveryPlan,
  retryDelaySeconds,
  sanitizeDisplayName,
  type ClaimedNotification,
  type PlatformSmtpConfig
} from '../../server/utils/notificationDelivery'

const KEY = 'una-llave-de-prueba-suficientemente-larga'

describe('secretBox', () => {
  it('cifra y descifra', () => {
    const sealed = encryptSecret('s3cr3t-ñ', KEY)
    expect(sealed.startsWith('v1:')).toBe(true)
    expect(sealed).not.toContain('s3cr3t')
    expect(decryptSecret(sealed, KEY)).toBe('s3cr3t-ñ')
  })

  it('cada cifrado es distinto (IV aleatorio)', () => {
    expect(encryptSecret('x', KEY)).not.toBe(encryptSecret('x', KEY))
  })

  it('con otra llave o datos alterados devuelve null', () => {
    const sealed = encryptSecret('x', KEY)
    expect(decryptSecret(sealed, 'otra-llave-distinta-de-la-original')).toBeNull()
    const parts = sealed.split(':')
    parts[3] = parts[3]!.slice(0, -2) + 'AA'
    expect(decryptSecret(parts.join(':'), KEY)).toBeNull()
    expect(decryptSecret('basura', KEY)).toBeNull()
  })

  it('rechaza llaves cortas', () => {
    expect(isUsableEncryptionKey('corta')).toBe(false)
    expect(isUsableEncryptionKey(KEY)).toBe(true)
    expect(() => encryptSecret('x', 'corta')).toThrow()
  })
})

describe('readPlatformSmtpConfig', () => {
  it('null si falta servidor o remitente', () => {
    expect(readPlatformSmtpConfig({})).toBeNull()
    expect(readPlatformSmtpConfig({ NOTIFICATIONS_SMTP_HOST: 'smtp-relay.brevo.com' })).toBeNull()
  })

  it('aplica valores por defecto', () => {
    const config = readPlatformSmtpConfig({
      NOTIFICATIONS_SMTP_HOST: 'smtp-relay.brevo.com',
      NOTIFICATIONS_FROM_EMAIL: 'avisos@flowbit.mx'
    })
    expect(config).toMatchObject({ port: 587, security: 'starttls', fromName: 'Flowbit', dailyLimit: 50 })
  })

  it('el puerto 465 implica SSL', () => {
    const config = readPlatformSmtpConfig({
      NOTIFICATIONS_SMTP_HOST: 'smtp.resend.com',
      NOTIFICATIONS_SMTP_PORT: '465',
      NOTIFICATIONS_FROM_EMAIL: 'avisos@flowbit.mx',
      NOTIFICATIONS_PLATFORM_DAILY_LIMIT: '20'
    })
    expect(config?.security).toBe('ssl')
    expect(config?.dailyLimit).toBe(20)
  })
})

describe('isPrivateAddress / isBlockedSmtpHost', () => {
  it('detecta direcciones internas', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) {
      expect(isPrivateAddress(ip)).toBe(true)
    }
    expect(isPrivateAddress('8.8.8.8')).toBe(false)
    expect(isPrivateAddress('172.32.0.1')).toBe(false)
  })

  it('bloquea nombres locales e IP internas sin resolver DNS', () => {
    expect(isBlockedSmtpHost('localhost')).toBe(true)
    expect(isBlockedSmtpHost('db.internal')).toBe(true)
    expect(isBlockedSmtpHost('127.0.0.1')).toBe(true)
    expect(isBlockedSmtpHost('smtp.gmail.com')).toBe(false)
  })
})

const platform: PlatformSmtpConfig = {
  host: 'smtp-relay.brevo.com',
  port: 587,
  security: 'starttls',
  user: 'u',
  password: 'p',
  fromEmail: 'avisos@flowbit.mx',
  fromName: 'Flowbit',
  dailyLimit: 50
}

const row = (overrides: Partial<ClaimedNotification['settings']> = {}, sent = 0): ClaimedNotification => ({
  id: 'n1',
  company_id: 'c1',
  event_type: 'payment_received',
  payload: {},
  recipients: ['dueno@acme.com'],
  attempts: 1,
  company: { name: 'Acme "SA"', email: 'contacto@acme.com', logo_url: null, primary_color: null },
  settings: {
    delivery_mode: 'platform',
    smtp_host: null,
    smtp_port: null,
    smtp_security: 'starttls',
    smtp_username: null,
    smtp_from_email: null,
    smtp_from_name: null,
    reply_to: null,
    password_ciphertext: null,
    ...overrides
  },
  platform_sent_24h: sent
})

describe('resolveDeliveryPlan', () => {
  const decrypt = (c: string) => decryptSecret(c, KEY)

  it('servidor de Flowbit: remitente de la plataforma y respuesta a la empresa', () => {
    const plan = resolveDeliveryPlan(row(), platform, decrypt)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.mode).toBe('platform')
    expect(plan.from).toEqual({ name: 'Acme SA vía Flowbit', address: 'avisos@flowbit.mx' })
    expect(plan.replyTo).toBe('contacto@acme.com')
    expect(plan.transport).toMatchObject({ secure: false, requireTLS: true, auth: { user: 'u', pass: 'p' } })
  })

  it('sin servidor de Flowbit se omite con motivo', () => {
    const plan = resolveDeliveryPlan(row(), null, decrypt)
    expect(plan).toMatchObject({ ok: false, status: 'skipped' })
  })

  it('respeta el tope diario por empresa', () => {
    const plan = resolveDeliveryPlan(row({}, 50), platform, decrypt)
    expect(plan).toMatchObject({ ok: false, status: 'skipped' })
    if (!plan.ok) expect(plan.reason).toContain('50')
  })

  it('SMTP propio: descifra la contraseña y usa el remitente de la empresa', () => {
    const plan = resolveDeliveryPlan(row({
      delivery_mode: 'smtp',
      smtp_host: 'smtp.gmail.com',
      smtp_port: 465,
      smtp_security: 'ssl',
      smtp_username: 'yo@gmail.com',
      smtp_from_email: 'yo@gmail.com',
      password_ciphertext: encryptSecret('app-pass', KEY)
    }, 999), platform, decrypt)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.transport).toMatchObject({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'yo@gmail.com', pass: 'app-pass' } })
    expect(plan.from).toEqual({ name: 'Acme SA', address: 'yo@gmail.com' })
  })

  it('SMTP propio sin contraseña legible falla con instrucción', () => {
    const plan = resolveDeliveryPlan(row({
      delivery_mode: 'smtp', smtp_host: 'smtp.gmail.com', smtp_port: 587, smtp_username: 'yo@gmail.com',
      smtp_from_email: 'yo@gmail.com', password_ciphertext: 'v1:roto:roto:roto'
    }), platform, decrypt)
    expect(plan).toMatchObject({ ok: false, status: 'failed' })
  })

  it('SMTP propio hacia red interna o puerto raro no se permite', () => {
    const base = { delivery_mode: 'smtp' as const, smtp_from_email: 'a@b.com' }
    expect(resolveDeliveryPlan(row({ ...base, smtp_host: '169.254.169.254', smtp_port: 587 }), platform, decrypt).ok).toBe(false)
    expect(resolveDeliveryPlan(row({ ...base, smtp_host: 'smtp.x.com', smtp_port: 6379 }), platform, decrypt).ok).toBe(false)
  })
})

describe('classifySendError', () => {
  it('error de credenciales: no se reintenta', () => {
    expect(classifySendError({ code: 'EAUTH', responseCode: 535, message: 'bad' }).retry).toBe(false)
  })

  it('error de conexión: se reintenta', () => {
    expect(classifySendError({ code: 'ETIMEDOUT', message: 'timeout' }).retry).toBe(true)
  })

  it('dominio inexistente: no se reintenta', () => {
    expect(classifySendError({ code: 'EDNS', message: 'nope' }).retry).toBe(false)
  })

  it('valores raros no rompen', () => {
    expect(classifySendError(null).message).toBe('Error desconocido')
  })
})

describe('retryDelaySeconds y sanitizeDisplayName', () => {
  it('espera exponencial con tope de una hora', () => {
    expect([1, 2, 3, 10].map(retryDelaySeconds)).toEqual([60, 120, 240, 3600])
  })

  it('limpia comillas y saltos del nombre del remitente', () => {
    expect(sanitizeDisplayName('Acme "SA"\r\nBcc: x')).toBe('Acme SA Bcc: x')
  })
})
