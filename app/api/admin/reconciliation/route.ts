import { getSession } from '@/lib/session'
import { isUuid } from '@/lib/validation'
import { query } from '@/lib/db'
import { jsonError, sameOriginOrError } from '@/lib/authorization'

export const runtime = 'nodejs'

export async function GET() {
  const session = await getSession()
  if (!session) return jsonError('Sessão necessária.', 401)
  if (session.role !== 'SUPER_ADMIN') return jsonError('Apenas o Super Admin pode revisar reconciliações.', 403)
  try {
    const result = await query<{
      id: string
      event_name: string
      provider: string
      event_type: string
      payment_id: string | null
      payment_status: string | null
      reason: string | null
      received_at: Date
    }>(`SELECT w.id,e.name AS event_name,w.provider,w.event_type,
          w.payload->>'paymentId' AS payment_id,w.payload->>'paymentStatus' AS payment_status,
          w.payload->>'reason' AS reason,w.received_at
       FROM webhook_deliveries w JOIN events e ON e.id=w.event_id
       WHERE w.status='needs_review' AND w.payload->>'manualReconciliation'='true'
       ORDER BY w.received_at DESC LIMIT 100`)
    return Response.json({ items: result.rows })
  } catch (error) {
    console.error('Falha ao carregar fila de reconciliação:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Fila de reconciliação indisponível.', 503)
  }
}

export async function PATCH(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const session = await getSession()
  if (!session) return jsonError('Sessão necessária.', 401)
  if (session.role !== 'SUPER_ADMIN') return jsonError('Apenas o Super Admin pode revisar reconciliações.', 403)
  try {
    const body = await request.json() as { deliveryId?: string }
    if (!isUuid(body.deliveryId)) return jsonError('Identificador de notificação inválido.', 400)
    const updated = await query<{ id: string }>(`UPDATE webhook_deliveries
       SET status='reviewed',reviewed_at=now(),reviewed_by_user_id=$2
       WHERE id=$1 AND status='needs_review' AND payload->>'manualReconciliation'='true'
       RETURNING id`, [body.deliveryId, session.id])
    if (!updated.rowCount) return jsonError('Alerta não encontrado ou já revisado.', 404)
    return Response.json({ ok: true, deliveryId: updated.rows[0].id })
  } catch (error) {
    console.error('Falha ao marcar reconciliação revisada:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível registrar a revisão.', 503)
  }
}
