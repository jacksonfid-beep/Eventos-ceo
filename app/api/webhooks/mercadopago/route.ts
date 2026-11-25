import { createHmac, timingSafeEqual } from 'node:crypto'
import { inTransaction, query } from '@/lib/db'
import { decryptMercadoPagoToken } from '@/lib/mp-tokens'
import { jsonError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'

function validSignature(signatureHeader: string | null, requestId: string | null, dataId: string): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET
  if (!secret || !signatureHeader || !requestId) return false
  const fields = Object.fromEntries(signatureHeader.split(',').map((entry) => entry.trim().split('=').map((part) => part.trim())))
  const ts = fields.ts
  const v1 = fields.v1
  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) return false
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`
  const expected = createHmac('sha256', secret).update(manifest).digest()
  const received = Buffer.from(v1, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export async function POST(request: Request) {
  const url = new URL(request.url)
  const body = await request.json().catch(() => ({})) as { data?: { id?: string }; id?: string; type?: string; action?: string }
  const dataId = String(body.data?.id ?? url.searchParams.get('data.id') ?? body.id ?? '')
  const eventId = url.searchParams.get('eventId')
  if (!process.env.MP_WEBHOOK_SECRET) return jsonError('MP_WEBHOOK_SECRET não configurado.', 503)
  if (!dataId) return jsonError('Identificador de pagamento ausente.', 400)
  if (!validSignature(request.headers.get('x-signature'), request.headers.get('x-request-id'), dataId)) return jsonError('Assinatura do webhook inválida.', 401)
  if (!isUuid(eventId)) return jsonError('Identificador de evento ausente ou inválido na URL de notificação.', 400)

  try {
    const eventToken = await query<{ token_ciphertext: Buffer | null }>('SELECT token_ciphertext FROM mp_contractor_tokens WHERE event_id=$1', [eventId])
    if (!eventToken.rowCount || !eventToken.rows[0].token_ciphertext) return jsonError('Credencial Mercado Pago do evento não localizada.', 503)
    const sellerToken = decryptMercadoPagoToken(eventToken.rows[0].token_ciphertext)
    const paymentResponse = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
      headers: { authorization: `Bearer ${sellerToken}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000),
    })
    const payment = await paymentResponse.json().catch(() => ({})) as {
      id?: number | string
      status?: string
      status_detail?: string
      external_reference?: string
      transaction_amount?: number | string
      transaction_amount_refunded?: number | string
      currency_id?: string
    }
    if (!paymentResponse.ok || !payment.external_reference || !payment.status) return jsonError('Notificação sem pagamento verificável.', 400)

    const context = await query<{
      id: string
      organization_id: string
      event_id: string
      lot_id: string
      quantity: number
      amount_total: string
      status: string
      token_ciphertext: Buffer | null
      provider_reference: string | null
    }>(`SELECT o.id,o.organization_id,o.event_id,o.lot_id,o.quantity,o.amount_total,o.status::text AS status,
        t.token_ciphertext,o.provider_reference
      FROM orders o JOIN events e ON e.id=o.event_id
      LEFT JOIN mp_contractor_tokens t ON t.event_id=e.id
      WHERE o.id=$1 AND o.event_id=$2`, [payment.external_reference, eventId])
    if (!context.rowCount) return jsonError('Referência de pedido desconhecida.', 404)
    const order = context.rows[0]
    if (!order.token_ciphertext) return jsonError('Credencial Mercado Pago do vendedor não localizada.', 503)
    if (String(payment.id) !== String(dataId) || payment.external_reference !== order.id || payment.currency_id !== 'BRL' || Math.abs(Number(payment.transaction_amount) - Number(order.amount_total)) > 0.01) {
      return jsonError('Os dados confirmados não correspondem ao pedido.', 409)
    }

    // Um mesmo pagamento pode gerar notificações de estados distintos. A chave
    // inclui o status confirmado para deduplicar reenvios sem descartar aprovação.
    const deliveryKey = `${dataId}:${payment.status}`
    const outcome = await inTransaction(async (client) => {
      const locked = await client.query<{ status: string }>('SELECT status::text AS status FROM orders WHERE id=$1 FOR UPDATE', [order.id])
      if (!locked.rowCount) throw new Error('Pedido não encontrado.')
      const eventState = await client.query<{ status: string; expires_at: Date | null; ends_at: Date | null }>(
        'SELECT status::text AS status,expires_at,ends_at FROM events WHERE id=$1 FOR UPDATE', [order.event_id],
      )
      if (!eventState.rowCount) throw new Error('Evento do pedido não existe.')
      const delivery = await client.query<{ id: string }>(`INSERT INTO webhook_deliveries(organization_id,event_id,provider,event_type,external_id,payload,status,processed_at)
        VALUES($1,$2,'mercadopago',$3,$4,$5::jsonb,'pending',now()) ON CONFLICT(provider,external_id) DO NOTHING RETURNING id`,
      [order.organization_id, order.event_id, `${body.type ?? body.action ?? 'payment'}:${payment.status}`, deliveryKey,
        JSON.stringify({ notificationId: body.id ?? null, paymentId: String(dataId), paymentStatus: payment.status, statusDetail: payment.status_detail ?? null })])
      if (!delivery.rowCount) return { duplicate: true, requiresManualReconciliation: false }
      const deliveryId = delivery.rows[0].id
      const manualReconciliation = async (reason: string) => {
        await client.query(`UPDATE webhook_deliveries SET status='needs_review',processed_at=now(),payload=payload||$2::jsonb WHERE id=$1`,
          [deliveryId, JSON.stringify({ manualReconciliation: true, reason })])
        return { duplicate: false, requiresManualReconciliation: true }
      }

      if (payment.status === 'approved') {
        if (locked.rows[0].status !== 'pending') {
          if (locked.rows[0].status === 'paid') {
            await client.query("UPDATE webhook_deliveries SET status='delivered',processed_at=now() WHERE id=$1", [deliveryId])
            return { duplicate: false, requiresManualReconciliation: false }
          }
          return manualReconciliation(`approved_payment_for_${locked.rows[0].status}_order`)
        }

        const state = eventState.rows[0]
        const closed = ['encerrado', 'finished', 'cancelled'].includes(state.status)
          || (state.expires_at && new Date(state.expires_at).getTime() <= Date.now())
          || (state.ends_at && new Date(state.ends_at).getTime() <= Date.now())
        if (closed) {
          await client.query('SELECT release_ticket_stock($1)', [order.id])
          return manualReconciliation('approved_after_event_closed')
        }

        const reservation = await client.query<{ status: string; expires_at: Date }>(
          'SELECT status::text AS status,expires_at FROM stock_reservations WHERE order_id=$1 FOR UPDATE', [order.id],
        )
        if (!reservation.rowCount || reservation.rows[0].status !== 'reserved' || new Date(reservation.rows[0].expires_at).getTime() <= Date.now()) {
          await client.query('SELECT release_ticket_stock($1)', [order.id])
          return manualReconciliation('approved_payment_without_live_reservation')
        }

        await client.query('SELECT confirm_ticket_stock($1)', [order.id])
        const buyers = await client.query<{ ordinal: number; cpf: string; full_name: string; phone: string | null; email: string | null; marketing_consent: boolean }>(
          'SELECT ordinal,cpf,full_name,phone,email,marketing_consent FROM checkout_buyers WHERE order_id=$1 ORDER BY ordinal', [order.id],
        )
        if (buyers.rowCount !== order.quantity) throw new Error('Quantidade de compradores não corresponde ao pedido.')
        for (const buyer of buyers.rows) {
          const participant = await client.query<{ id: string }>(`INSERT INTO participants(organization_id,cpf,full_name,phone,email,marketing_consent,marketing_consent_at)
            VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $6 THEN now() ELSE NULL END)
            ON CONFLICT(organization_id,cpf) DO UPDATE SET full_name=EXCLUDED.full_name,phone=COALESCE(EXCLUDED.phone,participants.phone),email=COALESCE(EXCLUDED.email,participants.email)
            RETURNING id`, [order.organization_id, buyer.cpf, buyer.full_name, buyer.phone, buyer.email, buyer.marketing_consent])
          await client.query('INSERT INTO tickets(event_id,lot_id,order_id,participant_id,cpf) VALUES($1,$2,$3,$4,$5)',
            [order.event_id, order.lot_id, order.id, participant.rows[0].id, buyer.cpf])
        }
      } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(payment.status ?? '') && locked.rows[0].status === 'pending') {
        await client.query('SELECT release_ticket_stock($1)', [order.id])
      } else if (payment.status === 'refunded' && locked.rows[0].status === 'paid') {
        const refundedAmount = Number(payment.transaction_amount_refunded)
        const orderAmount = Number(order.amount_total)
        if (!Number.isFinite(refundedAmount) || refundedAmount + 0.01 < orderAmount || payment.status_detail === 'partially_refunded') {
          return manualReconciliation('partial_or_unverified_refund_requires_review')
        }
        const tickets = await client.query<{ id: string; checked_in_at: Date | null }>(`SELECT t.id,ci.checked_in_at
          FROM tickets t LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
          WHERE t.order_id=$1 FOR UPDATE OF t`, [order.id])
        if (tickets.rowCount !== order.quantity || tickets.rows.some((ticket) => ticket.checked_in_at)) {
          return manualReconciliation(tickets.rowCount !== order.quantity ? 'refund_ticket_count_mismatch' : 'refund_after_checkin')
        }
        await client.query("UPDATE tickets SET status='refunded' WHERE order_id=$1 AND status='valid'", [order.id])
        const stock = await client.query('UPDATE ticket_lots SET sold_count=sold_count-$2,updated_at=now() WHERE id=$1 AND sold_count >= $2 RETURNING id',
          [order.lot_id, order.quantity])
        if (!stock.rowCount) throw new Error('Contagem de ingressos vendidos inconsistente durante reembolso.')
        await client.query(`UPDATE stock_reservations SET status='released',confirmed_at=NULL,released_at=now()
          WHERE order_id=$1 AND status='confirmed'`, [order.id])
        await client.query("UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1 AND status='paid'", [order.id])
      } else if (payment.status === 'charged_back' && locked.rows[0].status === 'paid') {
        const tickets = await client.query<{ id: string; checked_in_at: Date | null }>(`SELECT t.id,ci.checked_in_at
          FROM tickets t LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
          WHERE t.order_id=$1 FOR UPDATE OF t`, [order.id])
        if (tickets.rowCount !== order.quantity || tickets.rows.some((ticket) => ticket.checked_in_at)) {
          return manualReconciliation(tickets.rowCount !== order.quantity ? 'chargeback_ticket_count_mismatch' : 'chargeback_after_checkin')
        }
        // Revoga o acesso, mas conserva o estoque como vendido até a revisão
        // financeira do chargeback, evitando revenda antes da reconciliação.
        await client.query("UPDATE tickets SET status='refunded' WHERE order_id=$1 AND status='valid'", [order.id])
        await client.query("UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1 AND status='paid'", [order.id])
        return manualReconciliation('chargeback_access_revoked_financial_review_required')
      }

      await client.query("UPDATE webhook_deliveries SET status='delivered',processed_at=now() WHERE id=$1", [deliveryId])
      return { duplicate: false, requiresManualReconciliation: false }
    })
    return Response.json({ ok: true, ...outcome })
  } catch (error) {
    console.error('Falha ao processar webhook:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Webhook recebido, mas não foi possível processar; o provedor pode reenviar.', 503)
  }
}
