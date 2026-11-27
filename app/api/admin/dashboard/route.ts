import { getSession } from '@/lib/session'
import { query } from '@/lib/db'
import { jsonError } from '@/lib/authorization'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getSession()
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin pode consultar o painel global.', user ? 403 : 401)

  try {
    const [metricsResult, eventsResult, salesResult, activityResult] = await Promise.all([
      query(`SELECT
        (SELECT COUNT(*)::int FROM events WHERE is_test=FALSE) AS "eventCount",
        (SELECT COUNT(*)::int FROM tickets tk JOIN events ev ON ev.id=tk.event_id WHERE tk.status='valid' AND ev.is_test=FALSE) AS "ticketCount",
        (SELECT COUNT(DISTINCT tk.participant_id)::int FROM tickets tk JOIN events ev ON ev.id=tk.event_id WHERE ev.is_test=FALSE) AS "participantCount",
        (SELECT COUNT(*)::int FROM ticket_checkins ci JOIN tickets t ON t.id=ci.ticket_id JOIN events ev ON ev.id=t.event_id WHERE t.status='valid' AND ev.is_test=FALSE) AS "checkinCount",
        COALESCE((SELECT SUM(amount_total) FROM orders WHERE status='paid' AND NOT EXISTS (SELECT 1 FROM events ev WHERE ev.id=orders.event_id AND ev.is_test)),0)::numeric AS "grossRevenue",
        COALESCE((SELECT SUM(platform_fee_amount) FROM orders WHERE status='paid' AND NOT EXISTS (SELECT 1 FROM events ev WHERE ev.id=orders.event_id AND ev.is_test)),0)::numeric AS "platformFees",
        COALESCE((SELECT SUM(amount_total-platform_fee_amount) FROM orders WHERE status='paid' AND NOT EXISTS (SELECT 1 FROM events ev WHERE ev.id=orders.event_id AND ev.is_test)),0)::numeric AS "organizerNetRevenue"`),
      query(`SELECT e.id,(CASE WHEN e.is_test THEN '[TESTE] ' ELSE '' END)||e.name AS name,e.status::text AS status,e.starts_at AS "startsAt",e.venue_name AS "venueName",e.capacity,
        COALESCE((SELECT SUM(l.sold_count)::int FROM ticket_lots l WHERE l.event_id=e.id),0) AS "ticketCount",
        GREATEST(0,e.capacity-COALESCE((SELECT SUM(l.sold_count+l.reserved_count)::int FROM ticket_lots l WHERE l.event_id=e.id),0)) AS "availableCount",
        (SELECT COUNT(*)::int FROM ticket_checkins ci JOIN tickets t ON t.id=ci.ticket_id WHERE t.event_id=e.id AND t.status='valid') AS "checkinCount",
        COALESCE((SELECT SUM(o.amount_total) FROM orders o WHERE o.event_id=e.id AND o.status='paid'),0)::numeric AS "grossRevenue",
        COALESCE((SELECT SUM(o.amount_total-o.platform_fee_amount) FROM orders o WHERE o.event_id=e.id AND o.status='paid'),0)::numeric AS "organizerNetRevenue",
        COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'capacity',l.capacity,'sold',l.sold_count,
          'available',GREATEST(0,l.capacity-l.sold_count-l.reserved_count)) ORDER BY l.created_at)
          FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
        FROM events e ORDER BY e.starts_at DESC`),
      query(`WITH days AS (
        SELECT generate_series((timezone('America/Sao_Paulo',now())::date-6)::timestamp,
          timezone('America/Sao_Paulo',now())::date::timestamp,interval '1 day')::date AS day
      )
      SELECT to_char(days.day,'YYYY-MM-DD') AS day,
        COALESCE(SUM(o.amount_total) FILTER(WHERE o.status='paid'),0)::numeric AS revenue,
        COUNT(o.id) FILTER(WHERE o.status='paid')::int AS orders
      FROM days LEFT JOIN orders o ON (o.paid_at AT TIME ZONE 'America/Sao_Paulo')::date=days.day
        AND NOT EXISTS (SELECT 1 FROM events te WHERE te.id=o.event_id AND te.is_test)
      GROUP BY days.day ORDER BY days.day`),
      query(`SELECT kind,title,detail,occurred_at AS "occurredAt",color FROM (
        SELECT 'order'::text AS kind,'Pagamento confirmado'::text AS title,
          'Pedido · '||e.name||' · '||o.quantity||' ingresso(s)' AS detail,o.paid_at AS occurred_at,'emerald'::text AS color
        FROM orders o JOIN events e ON e.id=o.event_id WHERE o.status='paid' AND e.is_test=FALSE
        UNION ALL
        SELECT 'checkin'::text,'Entrada liberada'::text,p.full_name||' · '||e.name,ci.checked_in_at,'emerald'::text
        FROM ticket_checkins ci JOIN tickets t ON t.id=ci.ticket_id JOIN participants p ON p.id=t.participant_id JOIN events e ON e.id=t.event_id WHERE e.is_test=FALSE
        UNION ALL
        SELECT 'ticket'::text,'Ingresso nominal emitido'::text,p.full_name||' · '||e.name,t.issued_at,'amber'::text
        FROM tickets t JOIN participants p ON p.id=t.participant_id JOIN events e ON e.id=t.event_id WHERE t.status='valid' AND e.is_test=FALSE
      ) activity WHERE occurred_at IS NOT NULL ORDER BY occurred_at DESC LIMIT 8`),
    ])
    const metrics = metricsResult.rows[0]
    return Response.json({
      metrics: Object.fromEntries(Object.entries(metrics).map(([key, value]) => [key, Number(value ?? 0)])),
      events: eventsResult.rows.map((event) => ({
        ...event,
        capacity: Number(event.capacity),
        ticketCount: Number(event.ticketCount),
        availableCount: Number(event.availableCount),
        checkinCount: Number(event.checkinCount),
        grossRevenue: Number(event.grossRevenue),
        organizerNetRevenue: Number(event.organizerNetRevenue),
        lots: event.lots ?? [],
      })),
      dailySales: salesResult.rows.map((day) => ({ day: day.day, revenue: Number(day.revenue), orders: Number(day.orders) })),
      activity: activityResult.rows,
    })
  } catch (error) {
    console.error('Erro ao consultar painel executivo:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Dados do painel indisponíveis. Verifique banco e schema.', 503)
  }
}
