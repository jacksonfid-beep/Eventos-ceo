import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

function encryptionKey(): Buffer {
  const value = process.env.MP_TOKEN_ENCRYPTION_KEY
  if (!value) throw new Error('MP_TOKEN_ENCRYPTION_KEY não configurada; tokens do contratante não podem ser persistidos.')
  const key = Buffer.from(value, 'base64')
  if (key.length !== 32) throw new Error('MP_TOKEN_ENCRYPTION_KEY deve ser uma chave AES-256 em base64 (32 bytes).')
  return key
}

/** Envelope v1: nonce(12) || tag(16) || ciphertext. Armazenar apenas no campo BYTEA. */
export function encryptMercadoPagoToken(token: string): Buffer {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce)
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), ciphertext])
}

export function decryptMercadoPagoToken(envelope: Buffer): string {
  if (!Buffer.isBuffer(envelope) || envelope.length < 30 || envelope[0] !== 1) throw new Error('Envelope do token Mercado Pago inválido.')
  const nonce = envelope.subarray(1, 13)
  const tag = envelope.subarray(13, 29)
  const ciphertext = envelope.subarray(29)
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), nonce)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

export function tokenKeyId(): string {
  return process.env.MP_TOKEN_KEY_ID ?? 'env-aes256-v1'
}
