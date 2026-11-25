import { getSession } from '@/lib/session'

export async function GET() {
  const user = await getSession()
  if (!user) return Response.json({ error: 'Sessão ausente ou expirada.' }, { status: 401 })
  return Response.json({ user: { id: user.id, username: user.username, role: user.role, eventId: user.eventId, organizationId: user.organizationId } })
}
