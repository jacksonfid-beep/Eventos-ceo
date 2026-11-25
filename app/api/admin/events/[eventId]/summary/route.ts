import { getSession } from '@/lib/session'
import { query } from '@/lib/db'
import { canAccessEvent, hasPermission, jsonError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type RouteContext = { params: Promise<{ eventId: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  const user = await getSession()
  if (!user || !['SUPER_ADMIN', 'CONTRATANTE'].includes(user.role) || !canAccessEvent(user, eventId) || !hasPermission(user, 'sales.view')) {
    return jsonError('Sem acesso ao resumo deste evento.', user ? 403 : 401)
  }

  try {
    const result = await query(`SELECT e.id,e.name,e.status::text AS status,e.starts_at AS "startsAt",e.capacity,e.venue_name AS "venueName",
        e.timezone,e.bar_module_enabled AS "barModuleEnabled",
        COALESCE((SELECT SUM(l.sold_count)::int FROM ticket_lots l WHERE l.event_id=e.id),0) AS "ticketSold",
        GREATEST(0,e.capacity-COALESCE((SELECT SUM(l.sold_count+l.reserved_count)::int FROM ticket_lots l WHERE l.event_id=e.id),0)) AS "ticketAvailable",
        (SELECT COUNT(*)::int FROM ticket_checkins ci JOIN tickets t ON t.id=ci.ticket_id WHERE t.event_id=e.id AND t.status='valid') AS "checkins",
        COALESCE((SELECT SUM(o.amount_total-o.platform_fee_amount) FROM orders o WHERE o.event_id=e.id AND o.status='paid'),0)::numeric AS "organizerNetRevenue",
        CASE WHEN e.bar_module_enabled THEN COALESCE((SELECT SUM(bo.amount_total) FROM bar_orders bo WHERE bo.event_id=e.id AND bo.status='paid'),0)::numeric ELSE NULL END AS "barRevenue",
        COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'capacity',l.capacity,'sold',l.sold_count,
          'reserved',l.reserved_count,'available',GREATEST(0,l.capacity-l.sold_count-l.reserved_count)) ORDER BY l.created_at)
          FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
      FROM events e WHERE e.id=$1 AND ($2::text='SUPER_ADMIN' OR (e.organization_id=$3 AND ($4::uuid IS NULL OR e.id=$4)))`,
      [eventId, user.role, user.organizationId, user.eventId])
    if (!result.rowCount) return jsonError('Evento não encontrado ou fora do escopo deste login.', 404)
    const row = result.rows[0]
    return Response.json({
      event: {
        id: row.id,
        name: row.name,
        status: row.status,
        startsAt: row.startsAt,
        capacity: Number(row.capacity),
        venueName: row.venueName,
        timezone: row.timezone,
        barModuleEnabled: row.barModuleEnabled,
      },
      ticketSold: Number(row.ticketSold),
      ticketAvailable: Number(row.ticketAvailable),
      checkins: hasPermission(user, 'checkins.view') ? Number(row.checkins) : 0,
      organizerNetRevenue: hasPermission(user, 'finance.organizer.view') ? Number(row.organizerNetRevenue) : 0,
      barRevenue: row.barRevenue === null || !hasPermission(user, 'bar.operate') ? null : Number(row.barRevenue),
      lots: row.lots ?? [],
    })
  } catch (error) {
    console.error('Erro ao consultar resumo do evento:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Resumo do evento indisponível. Verifique banco e schema.', 503)
  }
}
