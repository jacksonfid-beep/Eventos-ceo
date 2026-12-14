import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { query } from '@/lib/db'

export const SESSION_COOKIE = 'ceo_eventos_session'
const SESSION_TTL_SECONDS = 60 * 60 * 8

export type UserRole = 'SUPER_ADMIN' | 'CONTRATANTE' | 'PORTARIA_BAR'
export interface SessionUser {
  id: string
  username: string
  role: UserRole
  organizationId: string | null
  eventId: string | null
  accessType: 'FIXED' | 'TEMPORARY'
  permissions: string[]
  mustChangePassword: boolean
  sessionVersion: number
  exp: number
}

function sessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('AUTH_SESSION_SECRET precisa conter ao menos 32 bytes.')
  return secret
}

const b64url = (value: Buffer | string) => Buffer.from(value).toString('base64url')

export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const derived = scryptSync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [algorithm, saltHex, hashHex] = encoded.split('$')
  if (algorithm !== 'scrypt' || !saltHex || !hashHex || !/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]{128}$/i.test(hashHex)) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function createSessionToken(user: Omit<SessionUser, 'exp'>): string {
  const payload: SessionUser = { ...user, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }
  const body = b64url(JSON.stringify(payload))
  const signature = createHmac('sha256', sessionSecret()).update(body).digest('base64url')
  return `${body}.${signature}`
}

export function verifySessionToken(token: string): SessionUser | null {
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra) return null
  try {
    const expected = createHmac('sha256', sessionSecret()).update(body).digest()
    const received = Buffer.from(signature, 'base64url')
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null
    const value = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<SessionUser>
    if (!value.id || !value.username || !['SUPER_ADMIN', 'CONTRATANTE', 'PORTARIA_BAR'].includes(value.role ?? '') || !Number.isFinite(value.exp) || !Number.isInteger(value.sessionVersion) || (value.exp as number) <= Date.now() / 1000) return null
    return value as SessionUser
  } catch {
    return null
  }
}

export async function getSession(): Promise<SessionUser | null> {
  try {
    const jar = await cookies()
    const token = jar.get(SESSION_COOKIE)?.value
    const session = token ? verifySessionToken(token) : null
    if (!session) return null
    const result = await query<{ active: boolean; role: UserRole; organization_id: string | null; event_id: string | null; status: string | null; event_expires_at: Date | null; user_starts_at: Date | null; user_expires_at: Date | null; access_type: 'FIXED' | 'TEMPORARY'; permissions: string[]; must_change_password: boolean; session_version: number }>(
      `SELECT u.active,u.role::text AS role,u.organization_id,u.event_id,e.status::text AS status,e.expires_at AS event_expires_at,
              u.starts_at AS user_starts_at,u.expires_at AS user_expires_at,u.access_type,u.permissions,u.must_change_password,u.session_version
       FROM event_users u LEFT JOIN events e ON e.id=u.event_id
       WHERE u.id=$1 AND lower(u.username)=lower($2)`, [session.id, session.username],
    )
    const user = result.rows[0]
    if (!user || !user.active || user.role !== session.role || user.event_id !== session.eventId || user.organization_id !== session.organizationId || user.access_type !== session.accessType || user.session_version !== session.sessionVersion) return null
    if (user.user_starts_at && new Date(user.user_starts_at).getTime() > Date.now()) return null
    if (user.event_id && user.status === 'cancelled') {
      await query('UPDATE event_users SET active=FALSE,updated_at=now() WHERE event_id=$1 AND active=TRUE', [user.event_id])
      return null
    }
    if (user.access_type === 'TEMPORARY' && user.user_expires_at && new Date(user.user_expires_at).getTime() <= Date.now()) {
      await query('UPDATE event_users SET active=FALSE,updated_at=now() WHERE id=$1', [session.id])
      return null
    }
    if (user.event_id && user.event_expires_at && new Date(user.event_expires_at).getTime() <= Date.now() && user.status !== 'encerrado') {
      await query("UPDATE events SET status='encerrado',updated_at=now() WHERE id=$1 AND status::text <> 'encerrado'", [user.event_id])
      await query("UPDATE event_users SET active=FALSE,updated_at=now() WHERE event_id=$1 AND active=TRUE", [user.event_id])
      return null
    }
    if (user.event_id && ['encerrado', 'finished'].includes(user.status ?? '')) return null
    return { ...session, permissions: Array.isArray(user.permissions) ? user.permissions : [], mustChangePassword: user.must_change_password }
  } catch {
    return null
  }
}

/** Invalida todas as sessões emitidas ao usuário (logout, troca de senha). */
export async function revokeUserSessions(userId: string): Promise<void> {
  await query('UPDATE event_users SET session_version=session_version+1,updated_at=now() WHERE id=$1', [userId])
}

export function sessionCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: SESSION_TTL_SECONDS }
}
