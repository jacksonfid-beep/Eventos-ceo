import { hkdfSync } from 'node:crypto'

/**
 * Deriva uma chave por finalidade a partir de AUTH_SESSION_SECRET (HKDF-SHA256),
 * para que sessões, QR de ingressos e hashes de rate limit não compartilhem a
 * mesma chave. Uma variável dedicada (ex.: TICKET_SIGNING_SECRET) tem prioridade
 * e permite rotacionar uma finalidade sem afetar as outras.
 */
export type KeyPurpose = 'ticket-signing' | 'rate-limit'

const DEDICATED_ENV: Record<KeyPurpose, string> = {
  'ticket-signing': 'TICKET_SIGNING_SECRET',
  'rate-limit': 'RATE_LIMIT_SECRET',
}

export function deriveKey(purpose: KeyPurpose): Buffer {
  const dedicated = process.env[DEDICATED_ENV[purpose]]
  if (dedicated) {
    if (Buffer.byteLength(dedicated) < 32) throw new Error(`${DEDICATED_ENV[purpose]} precisa conter ao menos 32 bytes.`)
    return Buffer.from(dedicated)
  }
  const master = process.env.AUTH_SESSION_SECRET
  if (!master || Buffer.byteLength(master) < 32) throw new Error('AUTH_SESSION_SECRET precisa conter ao menos 32 bytes.')
  return Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), `ceo-eventos:${purpose}:v1`, 32))
}
