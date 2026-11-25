import { createHmac, timingSafeEqual } from 'node:crypto'

export type OfflineTicket = {
  code: string
  signature: string
  name: string
  cpf: string
  lot: string
  status: 'valid'
}

export type OfflinePackage = {
  version: 1
  eventId: string
  eventName: string
  startsAt: string
  venueName: string
  generatedAt: string
  validUntil: string
  tickets: OfflineTicket[]
  signature: string
}

function secret(): string {
  const value = process.env.OFFLINE_PACKAGE_SECRET ?? process.env.AUTH_SESSION_SECRET
  if (!value) throw new Error('OFFLINE_PACKAGE_SECRET ou AUTH_SESSION_SECRET não configurado')
  return value
}

function unsignedPayload(value: Omit<OfflinePackage, 'signature'>): string {
  return JSON.stringify(value)
}

export function signOfflinePackage(value: Omit<OfflinePackage, 'signature'>): string {
  return createHmac('sha256', secret()).update(unsignedPayload(value)).digest('hex')
}

export function createOfflinePackage(value: Omit<OfflinePackage, 'signature'>): OfflinePackage {
  return { ...value, signature: signOfflinePackage(value) }
}

export function verifyOfflinePackage(value: OfflinePackage): boolean {
  const { signature: _signature, ...unsigned } = value
  const expected = Buffer.from(signOfflinePackage(unsigned), 'hex')
  const received = Buffer.from(value.signature, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}
