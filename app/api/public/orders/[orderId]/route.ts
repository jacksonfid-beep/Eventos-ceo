import { query } from '@/lib/db'
import { customerAccessTokenMatches } from '@/lib/customer-access'
import { isUuid } from '@/lib/validation'
import { jsonError } from '@/lib/authorization'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ orderId: string }> }

type OrderRow = {
  id: string
  status: string
  amount_total: string
  quantity: number
  event_name: string
  event_slug: string
  starts_at: Date
  venue_name: string
  customer_access_token_hash: string | null
}

export async function GET(request: Request, { params }: Context) {
  const { orderId } = await params
  const token = new URL(request.url).searchParams.get('token') ?? ''
  if (!isUuid(orderId)) return jsonError('Pedido inválido.', 400)
  try {
    const result = await query<OrderRow>(`SELECT o.id,o.status::text AS status,o.amount_total,o.quantity,
        e.name AS event_name,e.slug AS event_slug,e.starts_at,e.venue_name,o.customer_access_token_hash
      FROM orders o JOIN events e ON e.id=o.event_id WHERE o.id=$1`, [orderId])
    const order = result.rows[0]
    if (!order || !order.customer_access_token_hash || !customerAccessTokenMatches(token, order.customer_access_token_hash)) {
      return jsonError('Pedido não encontrado ou link expirado.', 404)
    }
    if (order.status !== 'paid') {
      return Response.json({ status: order.status, paid: false, tickets: [] })
    }
    const tickets = await query<{ code: string; name: string; cpf: string; lot: string; status: string; checked_in_at: Date | null }>(`SELECT t.public_code AS code,p.full_name AS name,t.cpf::text AS cpf,l.name AS lot,t.status::text AS status,ci.checked_in_at
      FROM tickets t JOIN participants p ON p.id=t.participant_id JOIN ticket_lots l ON l.id=t.lot_id
      LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id WHERE t.order_id=$1 ORDER BY t.created_at`, [order.id])
    return Response.json({
      status: order.status,
      paid: true,
      orderId: order.id,
      event: { name: order.event_name, slug: order.event_slug, startsAt: order.starts_at, venueName: order.venue_name },
      amountTotal: Number(order.amount_total),
      tickets: tickets.rows.map((ticket) => ({ ...ticket, cpf: `***.***.***-${ticket.cpf.slice(-2)}`, checkedInAt: ticket.checked_in_at })),
    })
  } catch (error) {
    console.error('Falha ao consultar pedido público:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível consultar o pedido.', 503)
  }
}
