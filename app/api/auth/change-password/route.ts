import { getSession, hashPassword, verifyPassword, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '@/lib/session'
import { clearLoginFailures, getLoginLock, loginRateLimitBuckets, recordLoginFailure } from '@/lib/login-rate-limit'
import { jsonError, sameOriginOrError } from '@/lib/authorization'
import { query } from '@/lib/db'
import { audit } from '@/lib/audit'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const session = await getSession()
  if (!session) return jsonError('Sessão necessária.', 401)
  try {
    const body = await request.json() as { currentPassword?: string; password?: string }
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (password.length < 12 || password.length > 1024) return jsonError('A senha deve ter entre 12 e 1024 caracteres.', 400)
    if (!currentPassword || currentPassword.length > 1024) return jsonError('Informe a senha atual.', 400)
    if (currentPassword === password) return jsonError('A nova senha deve ser diferente da atual.', 400)

    // Exige a senha atual: uma sessão roubada sozinha não basta para tomar a conta.
    // Erros contam no mesmo limite do login, para não virar força bruta de senha.
    const buckets = loginRateLimitBuckets(session.username.toLowerCase(), request)
    const lockedUntil = await getLoginLock(buckets)
    if (lockedUntil) return Response.json({ error: 'Muitas tentativas. Tente novamente em alguns minutos.' }, { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))), 'Cache-Control': 'no-store' } })
    const stored = await query<{ password_hash: string }>('SELECT password_hash FROM event_users WHERE id=$1 AND active=TRUE', [session.id])
    if (!stored.rowCount) return jsonError('Usuário inativo.', 403)
    if (!verifyPassword(currentPassword, stored.rows[0].password_hash)) {
      await recordLoginFailure(buckets)
      return jsonError('Senha atual incorreta.', 403)
    }
    await clearLoginFailures(buckets)

    const updated = await query<{ session_version: number }>('UPDATE event_users SET password_hash=$2,must_change_password=FALSE,session_version=session_version+1,updated_at=now() WHERE id=$1 AND active=TRUE RETURNING session_version', [session.id, hashPassword(password)])
    if (!updated.rowCount) return jsonError('Usuário inativo.', 403)
    await audit(request, 'auth.password_changed', session).catch(() => undefined)
    const token = createSessionToken({ ...session, mustChangePassword: false, sessionVersion: updated.rows[0].session_version })
    const response = Response.json({ ok: true })
    response.headers.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}; Max-Age=${sessionCookieOptions().maxAge}`)
    return response
  } catch (error) {
    console.error('Falha na troca de senha:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível alterar a senha.', 503)
  }
}
