import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export function createCustomerAccessToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('hex')
  return { token, hash: hashCustomerAccessToken(token) }
}

export function hashCustomerAccessToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function customerAccessTokenMatches(token: string, expectedHash: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(expectedHash) || !/^[a-f0-9]{64}$/.test(token)) return false
  const received = Buffer.from(hashCustomerAccessToken(token), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}
