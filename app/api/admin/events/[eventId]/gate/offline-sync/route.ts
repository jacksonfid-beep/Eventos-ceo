import { inTransaction } from '@/lib/db'
import { getSession } from '@/lib/session'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

type Context = { params: Promise<{ eventId: string }> }
type CheckinInput = { code?: string; checkedAt?: string; gateName?: string; deviceReference?: string }

export const runtime = 'nodejs'

export async function POST(request: Request, { params }: Context) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  const user = await getSession()
  if (!user || !canAccessEvent(user, eventId) || !hasPermission(user, 'gate.operate') || !['SUPER_ADMIN', 'CONTRATANTE', 'PORTARIA_BAR'].includes(user.role)) return jsonError('Sem permissão para sincronizar a portaria.', user ? 403 : 401)
  const body = await request.json().catch(() => ({})) as { checkins?: CheckinInput[] }
  if (!Array.isArray(body.checkins) || body.checkins.length > 5000) return jsonError('Pacote de check-ins inválido.', 400)

  try {
    const result = await inTransaction(async (client) => {
      const scopedEvent = await client.query('SELECT 1 FROM events WHERE id=$1 AND ($2::text=\'SUPER_ADMIN\' OR organization_id=$3) AND ($4::uuid IS NULL OR id=$4) LIMIT 1', [eventId,user.role,user.organizationId,user.eventId])
      if (!scopedEvent.rowCount) throw new Error('EVENT_NOT_FOUND')
      const synced: string[] = []
      const conflicts: { code: string; reason: string }[] = []
      for (const item of body.checkins!) {
        const code = String(item.code ?? '').trim().toUpperCase()
        if (!code) { conflicts.push({ code, reason: 'missing_code' }); continue }
        const ticket = await client.query<{ id: string; checked_in_at: Date | null }>(`SELECT t.id,ci.checked_in_at FROM tickets t LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
          WHERE t.event_id=$1 AND t.public_code=$2 AND t.status='valid' FOR UPDATE OF t`, [eventId, code])
        if (!ticket.rowCount) { conflicts.push({ code, reason: 'invalid_ticket' }); continue }
        if (ticket.rows[0].checked_in_at) { conflicts.push({ code, reason: 'already_checked_in' }); continue }
        await client.query(`INSERT INTO ticket_checkins(ticket_id,checked_in_at,gate_name,operator_reference,device_reference)
          VALUES($1,COALESCE($2::timestamptz,now()),$3,$4,$5)`, [ticket.rows[0].id, item.checkedAt && !Number.isNaN(Date.parse(item.checkedAt)) ? new Date(item.checkedAt).toISOString() : null, String(item.gateName ?? 'Portaria offline').slice(0, 120), user.id, String(item.deviceReference ?? 'offline-gateway').slice(0, 120)])
        synced.push(code)
      }
      return { synced, conflicts }
    })
    return Response.json({ ok: true, ...result })
  } catch (error) {
    console.error('Falha ao sincronizar portaria offline:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível sincronizar os check-ins offline.', 503)
  }
}
