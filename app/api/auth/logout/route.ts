import { getSession, revokeUserSessions, SESSION_COOKIE } from '@/lib/session'
import { sameOriginOrError } from '@/lib/authorization'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  // Revoga o token no servidor: um cookie copiado antes do logout deixa de valer.
  const session = await getSession()
  if (session) await revokeUserSessions(session.id).catch((error) => console.error('Falha ao revogar sessão:', error instanceof Error ? error.message : 'erro interno'))
  const response = Response.json({ ok: true })
  response.headers.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)
  return response
}
