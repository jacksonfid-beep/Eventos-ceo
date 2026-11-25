import { createHmac, timingSafeEqual } from 'node:crypto'
import { deriveKey } from './derived-keys'

function secret(): Buffer {
  return deriveKey('ticket-signing')
}

export function signTicketCode(code: string, eventId: string): string {
  return createHmac('sha256', secret()).update(`${eventId}:${code.toUpperCase()}`).digest('hex')
}

export function verifyTicketCodeSignature(code: string, eventId: string, signature: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = Buffer.from(signTicketCode(code, eventId), 'hex')
  const received = Buffer.from(signature, 'hex')
  return expected.length === received.length && timingSafeEqual(expected, received)
}
