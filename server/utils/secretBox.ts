import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * Cifrado simétrico de secretos guardados en la base (TRY-35: contraseña SMTP
 * de cada empresa). AES-256-GCM con una llave que vive solo en el servidor
 * (`NOTIFICATIONS_ENCRYPTION_KEY`). La base guarda `v1:<iv>:<tag>:<cifrado>`
 * en base64url; sin la llave el valor no sirve aunque se filtre.
 *
 * La llave puede ser cualquier texto largo: se deriva a 32 bytes con SHA-256.
 * Genera una con `openssl rand -base64 32`. Si se cambia, las contraseñas ya
 * guardadas dejan de poder leerse y cada empresa debe volver a escribir la suya.
 *
 * Funciones puras (sin h3) para poder probarlas con Vitest.
 */

const VERSION = 'v1'
const IV_BYTES = 12
const MIN_KEY_LENGTH = 16

const deriveKey = (secret: string): Buffer => {
  if (secret.length < MIN_KEY_LENGTH) {
    throw new Error('NOTIFICATIONS_ENCRYPTION_KEY debe tener al menos 16 caracteres')
  }
  return createHash('sha256').update(secret, 'utf8').digest()
}

export const isUsableEncryptionKey = (secret: string | null | undefined): secret is string =>
  typeof secret === 'string' && secret.length >= MIN_KEY_LENGTH

export const encryptSecret = (plain: string, secret: string): string => {
  const key = deriveKey(secret)
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join(':')
}

/** Devuelve `null` si el valor no tiene el formato esperado o la llave no coincide. */
export const decryptSecret = (payload: string, secret: string): string | null => {
  const parts = payload.split(':')
  if (parts.length !== 4 || parts[0] !== VERSION) return null
  try {
    const key = deriveKey(secret)
    const iv = Buffer.from(parts[1]!, 'base64url')
    const tag = Buffer.from(parts[2]!, 'base64url')
    const data = Buffer.from(parts[3]!, 'base64url')
    if (iv.length !== IV_BYTES || tag.length !== 16) return null
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
