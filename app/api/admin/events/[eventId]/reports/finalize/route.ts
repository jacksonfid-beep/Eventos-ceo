import { inTransaction } from '@/lib/db'
import { getSession } from '@/lib/session'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'
type RouteContext = { params: Promise<{ eventId: string }> }

export async function POST(request: Request, { params }: RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  if (!user || !canAccessEvent(user, eventId) || !hasPermission(user, 'reports.export') || !['SUPER_ADMIN','CONTRATANTE'].includes(user.role)) {
    return jsonError('Sem permissão para encerrar este evento.', user ? 403 : 401)
  }
  try {
    const reports = await inTransaction(async (client) => {
      const event = await client.query<{ id: string; name: string; status: string; final_report_generated_at: Date | null }>(`SELECT id,name,status::text AS status,final_report_generated_at FROM events
        WHERE id=$1 AND ($2::text='SUPER_ADMIN' OR (organization_id=$3 AND ($4::uuid IS NULL OR id=$4))) FOR UPDATE`, [eventId,user.role,user.organizationId,user.eventId])
      if (!event.rowCount) throw new Error('EVENT_NOT_FOUND')
      const alreadyFinalized = event.rows[0].status === 'encerrado' && !!event.rows[0].final_report_generated_at
      if (alreadyFinalized && user.role !== 'SUPER_ADMIN') throw new Error('ALREADY_FINALIZED')

      const [finance,gate,bar] = await Promise.all([
        client.query(`SELECT o.id AS "pedido",o.created_at AS "criadoEm",o.paid_at AS "pagoEm",o.status::text AS status,
          o.payment_method AS "formaPagamento",o.amount_total AS "totalBRL",
          CASE WHEN o.status='paid' THEN o.platform_fee_amount ELSE 0 END AS "taxaPlataformaBRL",
          CASE WHEN o.status='paid' THEN o.amount_total-o.platform_fee_amount ELSE 0 END AS "repasseContratanteBRL",o.quantity AS quantidade,
          e.name AS evento FROM orders o JOIN events e ON e.id=o.event_id WHERE o.event_id=$1 ORDER BY o.created_at`, [eventId]),
        client.query(`SELECT t.public_code AS "codigoIngresso",p.full_name AS nome,
          '***.***.***-'||right(t.cpf::text,2) AS cpfMascarado,l.name AS lote,
          t.issued_at AS emitidoEm,ci.checked_in_at AS entradaEm,ci.gate_name AS portaria
          FROM tickets t JOIN participants p ON p.id=t.participant_id JOIN ticket_lots l ON l.id=t.lot_id
          LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id WHERE t.event_id=$1 ORDER BY lower(p.full_name),t.cpf`, [eventId]),
        client.query(`SELECT bo.id AS pedido,bo.created_at AS "criadoEm",bo.paid_at AS "pagoEm",bo.status::text AS status,
          bo.payment_method AS "formaPagamento",bo.amount_total AS "totalBRL",bp.name AS produto,bi.quantity AS quantidade,
          bv.code AS ficha FROM bar_orders bo LEFT JOIN bar_order_items bi ON bi.bar_order_id=bo.id
          LEFT JOIN bar_products bp ON bp.id=bi.product_id LEFT JOIN bar_vouchers bv ON bv.order_item_id=bi.id
          WHERE bo.event_id=$1 ORDER BY bo.created_at`, [eventId]),
      ])
      const generatedAt = event.rows[0].final_report_generated_at ?? (await client.query<{ at: Date }>('SELECT now() AS at')).rows[0].at
      if (!alreadyFinalized) {
        await client.query(`UPDATE events SET status='encerrado',final_report_generated_at=COALESCE(final_report_generated_at,now()),updated_at=now() WHERE id=$1`, [eventId])
        await client.query(`UPDATE event_users SET active=FALSE,updated_at=now() WHERE event_id=$1 AND active=TRUE`, [eventId])
      }
      return { eventName:event.rows[0].name,generatedAt,alreadyFinalized,finance:finance.rows,gate:gate.rows,bar:bar.rows }
    })
    return Response.json({ ok:true,eventName:reports.eventName,generatedAt:reports.generatedAt,reports })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'EVENT_NOT_FOUND') return jsonError('Evento não encontrado ou fora do seu escopo.', 404)
    if (message === 'ALREADY_FINALIZED') return jsonError('Os relatórios finais já foram gerados; a reexportação é reservada ao Super Admin.', 409)
    console.error('Falha ao finalizar relatórios:', message || 'erro interno')
    return jsonError('Não foi possível gerar os relatórios finais.', 503)
  }
}
