import { query } from '@/lib/db'
import { getSession } from '@/lib/session'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { createOfflinePackage } from '@/lib/offline-package'
import { signTicketCode } from '@/lib/ticket-security'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ eventId: string }> }

export async function GET(request: Request, { params }: Context) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  const user = await getSession()
  if (!user || !canAccessEvent(user, eventId) || !hasPermission(user, 'gate.operate') || !['SUPER_ADMIN', 'CONTRATANTE'].includes(user.role)) return jsonError('Sem permissão para preparar a portaria offline.', user ? 403 : 401)

  try {
    const event = await query<{ name: string; starts_at: Date; venue_name: string; sales_cutoff_at: Date | null; status: string }>(`SELECT name,starts_at,venue_name,sales_cutoff_at,status::text AS status FROM events WHERE id=$1 AND ($2::text='SUPER_ADMIN' OR organization_id=$3)`, [eventId,user.role,user.organizationId])
    if (!event.rowCount) return jsonError('Evento não encontrado.', 404)
    const row = event.rows[0]
    if (['cancelled', 'finished', 'encerrado'].includes(row.status)) return jsonError('Evento encerrado ou cancelado.', 409)
    if (!row.sales_cutoff_at || new Date(row.sales_cutoff_at).getTime() > Date.now()) return jsonError('Encerre as vendas antes de preparar a operação offline.', 409, 'SALES_NOT_CLOSED')

    const tickets = await query<{ code: string; event_id: string; name: string; cpf: string; lot: string; status: 'valid' }>(`SELECT t.public_code AS code,t.event_id,p.full_name AS name,t.cpf::text AS cpf,l.name AS lot,t.status::text AS status
      FROM tickets t JOIN participants p ON p.id=t.participant_id JOIN ticket_lots l ON l.id=t.lot_id
      WHERE t.event_id=$1 AND t.status='valid' ORDER BY lower(p.full_name),t.cpf`, [eventId])
    const generatedAt = new Date()
    const value = createOfflinePackage({
      version: 1,
      eventId,
      eventName: row.name,
      startsAt: row.starts_at.toISOString(),
      venueName: row.venue_name,
      generatedAt: generatedAt.toISOString(),
      validUntil: new Date(new Date(row.starts_at).getTime() + 24 * 60 * 60 * 1000).toISOString(),
      tickets: tickets.rows.map((ticket) => ({ code: ticket.code, signature: signTicketCode(ticket.code, ticket.event_id), name: ticket.name, cpf: `***.***.***-${ticket.cpf.slice(-2)}`, lot: ticket.lot, status: 'valid' as const })),
    })
    return new Response(JSON.stringify(value, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="portaria-offline-${eventId}.json"`, 'cache-control': 'no-store' } })
  } catch (error) {
    console.error('Falha ao gerar pacote offline:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível preparar o pacote offline.', 503)
  }
}
