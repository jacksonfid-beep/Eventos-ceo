import { query } from '@/lib/db'
import { createSessionToken, hashPassword, sessionCookieOptions, verifyPassword, SESSION_COOKIE } from '@/lib/session'
import { clearLoginFailures, getLoginLock, loginRateLimitBuckets, recordLoginFailure } from '@/lib/login-rate-limit'
import { sameOriginOrError } from '@/lib/authorization'

export const runtime = 'nodejs'

// Verifica a senha mesmo quando o nome de usuário não existe, reduzindo diferenças de tempo observáveis.
const DUMMY_PASSWORD_HASH = hashPassword('login-dummy-verification-only')

export async function POST(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  try {
    const body = await request.json() as { username?: string; password?: string }
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
    const password = body.password
    if (!username || typeof password !== 'string' || !password || username.length > 180 || password.length > 1024) {
      return Response.json({ error: 'Informe usuário e senha.' }, { status: 400 })
    }

    const buckets = loginRateLimitBuckets(username, request)
    const lockedUntil = await getLoginLock(buckets)
    if (lockedUntil) {
      const retryAfter = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
      return Response.json({ error: 'Muitas tentativas. Tente novamente em alguns minutos.' }, {
        status: 429,
        headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' },
      })
    }

    const result = await query<{
      id: string; username: string; role: 'SUPER_ADMIN' | 'CONTRATANTE' | 'PORTARIA_BAR';
      organization_id: string | null; event_id: string | null; active: boolean; password_hash: string;
      event_status: string | null; event_expires_at: Date | null; user_starts_at: Date | null; user_expires_at: Date | null; access_type: 'FIXED' | 'TEMPORARY'; permissions: string[]; must_change_password: boolean; session_version: number;
    }>(`SELECT u.id, u.username, u.role::text AS role, u.organization_id, u.event_id, u.active, u.password_hash,
                e.status::text AS event_status, e.expires_at AS event_expires_at,u.starts_at AS user_starts_at,u.expires_at AS user_expires_at,u.access_type,u.permissions,u.must_change_password,u.session_version
         FROM event_users u
         LEFT JOIN events e ON e.id = u.event_id
         WHERE lower(u.username) = $1
         LIMIT 2`, [username])
    const user = result.rows.length === 1 ? result.rows[0] : null
    const passwordMatches = verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH)
    if (!user || !user.active || !passwordMatches) {
      await recordLoginFailure(buckets)
      return Response.json({ error: 'Usuário ou senha inválidos.' }, { status: 401 })
    }

    await clearLoginFailures(buckets)
    if (user.user_starts_at && new Date(user.user_starts_at).getTime() > Date.now()) {
      return Response.json({ error: 'Acesso ainda não está vigente.' }, { status: 403 })
    }
    if (user.access_type === 'TEMPORARY' && user.user_expires_at && new Date(user.user_expires_at).getTime() <= Date.now()) {
      await query('UPDATE event_users SET active=FALSE,updated_at=now() WHERE id=$1', [user.id])
      return Response.json({ error: 'Acesso temporário expirado.' }, { status: 403 })
    }
    if (user.event_id && user.event_status === 'cancelled') {
      await query('UPDATE event_users SET active=FALSE,updated_at=now() WHERE event_id=$1 AND active=TRUE', [user.event_id])
      return Response.json({ error: 'O evento foi cancelado; os acessos foram desativados.' }, { status: 403 })
    }
    if (user.event_id && (user.event_status === 'encerrado' || user.event_status === 'finished' || (user.event_expires_at && new Date(user.event_expires_at).getTime() <= Date.now()))) {
      await query("UPDATE events SET status='encerrado',updated_at=now() WHERE id=$1 AND status::text <> 'encerrado'", [user.event_id])
      await query("UPDATE event_users SET active=FALSE,updated_at=now() WHERE event_id=$1 AND active=TRUE", [user.event_id])
      return Response.json({ error: 'Acesso do evento encerrado.' }, { status: 403 })
    }
    const token = createSessionToken({ id: user.id, username: user.username, role: user.role, organizationId: user.organization_id, eventId: user.event_id, accessType: user.access_type, permissions: user.permissions ?? [], mustChangePassword: user.must_change_password, sessionVersion: user.session_version })
    const response = Response.json({ ok: true, user: { username: user.username, role: user.role, eventId: user.event_id, mustChangePassword: user.must_change_password } })
    response.headers.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}; Max-Age=${sessionCookieOptions().maxAge}`)
    return response
  } catch (error) {
    console.error('Falha de login:', error instanceof Error ? error.message : 'erro interno')
    return Response.json({ error: 'Autenticação indisponível. Verifique banco e configuração do servidor.' }, { status: 503 })
  }
}
