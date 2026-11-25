import { inTransaction } from '@/lib/db'
import { jsonError } from '@/lib/authorization'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return jsonError('Não autorizado.', 401)
  try {
    const closed = await inTransaction(async (client) => {
      const expiredReservations = await client.query<{ count: number }>('SELECT expire_ticket_reservations($1)::int AS count', [1000])
      const events = await client.query<{ id: string }>(`UPDATE events SET status='encerrado', updated_at=now()
        WHERE status::text IN ('published','draft') AND expires_at IS NOT NULL AND expires_at <= now()
        RETURNING id`)
      if (events.rowCount) await client.query(`UPDATE event_users SET active=FALSE, updated_at=now()
        WHERE event_id=ANY($1::uuid[]) AND active=TRUE`, [events.rows.map((event) => event.id)])
      return { eventIds: events.rows.map((event) => event.id), expiredReservations: Number(expiredReservations.rows[0]?.count ?? 0) }
    })
    return Response.json({ closedCount: closed.eventIds.length, eventIds: closed.eventIds, expiredReservations: closed.expiredReservations })
  } catch (error) {
    console.error('Falha ao expirar eventos:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Rotina de expiração indisponível.', 503)
  }
}
