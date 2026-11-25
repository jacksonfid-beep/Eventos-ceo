import { createHmac } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CPFS, closeDb, db, hasTestDb, resetDb, seedEvent, seedPendingOrder, uuid, type Seed } from './helpers/db'

const suite = hasTestDb ? describe : describe.skip

type Payment = Record<string, unknown>
let paymentResponse: { ok: boolean; body: Payment } = { ok: true, body: {} }

function sign(dataId: string, requestId: string, secret = process.env.MP_WEBHOOK_SECRET!) {
  const ts = String(Date.now())
  const v1 = createHmac('sha256', secret).update(`id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`).digest('hex')
  return `ts=${ts},v1=${v1}`
}

async function notify(seed: Seed, dataId: string, opts: { signature?: string | null; requestId?: string; eventId?: string } = {}) {
  const { POST } = await import('@/app/api/webhooks/mercadopago/route')
  const requestId = opts.requestId ?? uuid()
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-request-id': requestId }
  const signature = opts.signature === undefined ? sign(dataId, requestId) : opts.signature
  if (signature) headers['x-signature'] = signature
  const url = `https://app.test/api/webhooks/mercadopago?eventId=${opts.eventId ?? seed.eventId}`
  return POST(new Request(url, { method: 'POST', headers, body: JSON.stringify({ type: 'payment', data: { id: dataId } }) }))
}

function mpReturns(orderId: string, amount: number, status: string, extra: Payment = {}, dataId = '1001') {
  paymentResponse = { ok: true, body: { id: Number(dataId), status, external_reference: orderId, transaction_amount: amount, currency_id: 'BRL', ...extra } }
}

const one = async <T>(sql: string, params: unknown[] = []) => (await db().query(sql, params)).rows[0] as T
const count = async (sql: string, params: unknown[] = []) => Number((await db().query(sql, params)).rows[0].n)

suite('webhook Mercado Pago (PostgreSQL real)', () => {
  let seed: Seed

  beforeEach(async () => {
    process.env.MP_WEBHOOK_SECRET = 'segredo-webhook-de-teste'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(paymentResponse.body), { status: paymentResponse.ok ? 200 : 404 })))
    await resetDb()
    seed = await seedEvent()
  })
  afterAll(async () => { vi.unstubAllGlobals(); await closeDb() })

  describe('autenticação e validação', () => {
    it('503 sem MP_WEBHOOK_SECRET', async () => {
      delete process.env.MP_WEBHOOK_SECRET
      expect((await notify(seed, '1001', { signature: null })).status).toBe(503)
    })
    it('400 sem identificador de pagamento', async () => {
      const { POST } = await import('@/app/api/webhooks/mercadopago/route')
      const res = await POST(new Request(`https://app.test/x?eventId=${seed.eventId}`, { method: 'POST', body: '{}' }))
      expect(res.status).toBe(400)
    })
    it('401 sem assinatura, com segredo errado ou com id adulterado', async () => {
      expect((await notify(seed, '1001', { signature: null })).status).toBe(401)
      expect((await notify(seed, '1001', { signature: sign('1001', 'r1', 'outro-segredo'), requestId: 'r1' })).status).toBe(401)
      expect((await notify(seed, '1001', { signature: sign('9999', 'r2'), requestId: 'r2' })).status).toBe(401)
      expect(fetch).not.toHaveBeenCalled()
    })
    it('400 com eventId inválido na URL', async () => {
      expect((await notify(seed, '1001', { eventId: 'nao-e-uuid' })).status).toBe(400)
    })
    it('400 quando o Mercado Pago não confirma o pagamento', async () => {
      paymentResponse = { ok: false, body: { message: 'not found' } }
      expect((await notify(seed, '1001')).status).toBe(400)
    })
  })

  describe('pagamento aprovado', () => {
    it('confirma o pedido, emite um ingresso por comprador e move o estoque de reservado para vendido', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 2)
      mpReturns(orderId, amount, 'approved')
      const res = await notify(seed, '1001')
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ ok: true, duplicate: false, requiresManualReconciliation: false })
      expect((await one<{ status: string }>('SELECT status::text FROM orders WHERE id=$1', [orderId])).status).toBe('paid')
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1 AND status=\'valid\'', [orderId])).toBe(2)
      expect(await one('SELECT reserved_count,sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ reserved_count: 0, sold_count: 2 })
      expect((await one<{ status: string }>('SELECT status::text FROM webhook_deliveries WHERE external_id=\'1001:approved\'')).status).toBe('delivered')
    })

    it('é idempotente: reenvio da mesma notificação não duplica ingressos nem estoque', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 2)
      mpReturns(orderId, amount, 'approved')
      await notify(seed, '1001')
      const second = await notify(seed, '1001')
      expect(await second.json()).toMatchObject({ ok: true, duplicate: true })
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1', [orderId])).toBe(2)
      expect(await one('SELECT reserved_count,sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ reserved_count: 0, sold_count: 2 })
    })

    it('é idempotente sob concorrência: duas entregas simultâneas emitem os ingressos uma única vez', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 2)
      mpReturns(orderId, amount, 'approved')
      const results = await Promise.all([notify(seed, '1001'), notify(seed, '1001'), notify(seed, '1001')])
      expect(results.every((r) => r.status === 200)).toBe(true)
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1', [orderId])).toBe(2)
      expect(await count('SELECT count(*) AS n FROM webhook_deliveries WHERE external_id=\'1001:approved\'')).toBe(1)
      expect(await one('SELECT sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ sold_count: 2 })
    })

    it('409 quando o valor pago não bate com o pedido; nada é emitido', async () => {
      const { orderId } = await seedPendingOrder(seed, 1)
      mpReturns(orderId, 1, 'approved')
      expect((await notify(seed, '1001')).status).toBe(409)
      expect((await one<{ status: string }>('SELECT status::text FROM orders WHERE id=$1', [orderId])).status).toBe('pending')
      expect(await count('SELECT count(*) AS n FROM tickets')).toBe(0)
    })

    it('409 quando a moeda não é BRL', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 1)
      mpReturns(orderId, amount, 'approved', { currency_id: 'USD' })
      expect((await notify(seed, '1001')).status).toBe(409)
      expect(await count('SELECT count(*) AS n FROM tickets')).toBe(0)
    })

    it('404 quando a referência aponta para pedido de outro evento (não vaza entre contratantes)', async () => {
      const other = await seedEvent()
      const { orderId, amount } = await seedPendingOrder(other, 1)
      mpReturns(orderId, amount, 'approved')
      expect((await notify(seed, '1001')).status).toBe(404)
      expect((await one<{ status: string }>('SELECT status::text FROM orders WHERE id=$1', [orderId])).status).toBe('pending')
    })

    it('reserva expirada: não emite ingresso, libera o estoque e marca revisão manual', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 1)
      await db().query("UPDATE stock_reservations SET expires_at=now()-interval '1 minute' WHERE order_id=$1", [orderId])
      mpReturns(orderId, amount, 'approved')
      const res = await notify(seed, '1001')
      expect(await res.json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets')).toBe(0)
      expect(await one('SELECT reserved_count,sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ reserved_count: 0, sold_count: 0 })
      expect((await one<{ status: string }>('SELECT status::text FROM webhook_deliveries WHERE external_id=\'1001:approved\'')).status).toBe('needs_review')
    })

    it('aprovação após o evento encerrar: sem ingresso, estoque liberado, revisão manual', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 1)
      await db().query("UPDATE events SET status='encerrado' WHERE id=$1", [seed.eventId])
      mpReturns(orderId, amount, 'approved')
      expect(await (await notify(seed, '1001')).json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets')).toBe(0)
      expect(await one('SELECT reserved_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ reserved_count: 0 })
    })

    it('aprovação para pedido já cancelado: revisão manual, sem emitir ingresso', async () => {
      const { orderId, amount } = await seedPendingOrder(seed, 1)
      mpReturns(orderId, amount, 'rejected', {}, '1000')
      await notify(seed, '1000')
      mpReturns(orderId, amount, 'approved', {}, '1001')
      expect(await (await notify(seed, '1001')).json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets')).toBe(0)
    })
  })

  describe('pagamento recusado/cancelado', () => {
    it.each(['rejected', 'cancelled'])('%s libera a reserva e cancela o pedido pendente', async (status) => {
      const { orderId, amount } = await seedPendingOrder(seed, 2)
      mpReturns(orderId, amount, status)
      expect((await notify(seed, '1001')).status).toBe(200)
      expect((await one<{ status: string }>('SELECT status::text FROM orders WHERE id=$1', [orderId])).status).toBe('cancelled')
      expect(await one('SELECT reserved_count,sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ reserved_count: 0, sold_count: 0 })
    })
  })

  describe('reembolso e chargeback', () => {
    async function paidOrder(quantity = 1) {
      const { orderId, amount } = await seedPendingOrder(seed, quantity)
      mpReturns(orderId, amount, 'approved', {}, '2000')
      await notify(seed, '2000')
      return { orderId, amount }
    }

    it('reembolso total revoga os ingressos e devolve o estoque', async () => {
      const { orderId, amount } = await paidOrder(2)
      mpReturns(orderId, amount, 'refunded', { transaction_amount_refunded: amount }, '2000')
      expect((await notify(seed, '2000')).status).toBe(200)
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1 AND status=\'refunded\'', [orderId])).toBe(2)
      expect((await one<{ status: string }>('SELECT status::text FROM orders WHERE id=$1', [orderId])).status).toBe('refunded')
      expect(await one('SELECT sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ sold_count: 0 })
    })

    it('reembolso parcial NÃO revoga ingressos; vai para revisão manual', async () => {
      const { orderId, amount } = await paidOrder(1)
      mpReturns(orderId, amount, 'refunded', { transaction_amount_refunded: 10 }, '2000')
      expect(await (await notify(seed, '2000')).json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1 AND status=\'valid\'', [orderId])).toBe(1)
    })

    it('reembolso depois do check-in não revoga o ingresso usado; revisão manual', async () => {
      const { orderId, amount } = await paidOrder(1)
      await db().query('INSERT INTO ticket_checkins(ticket_id) SELECT id FROM tickets WHERE order_id=$1', [orderId])
      mpReturns(orderId, amount, 'refunded', { transaction_amount_refunded: amount }, '2000')
      expect(await (await notify(seed, '2000')).json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1 AND status=\'valid\'', [orderId])).toBe(1)
    })

    it('chargeback revoga o acesso, mantém o estoque como vendido e exige revisão financeira', async () => {
      const { orderId, amount } = await paidOrder(1)
      mpReturns(orderId, amount, 'charged_back', {}, '2000')
      expect(await (await notify(seed, '2000')).json()).toMatchObject({ requiresManualReconciliation: true })
      expect(await count('SELECT count(*) AS n FROM tickets WHERE order_id=$1 AND status=\'refunded\'', [orderId])).toBe(1)
      expect(await one('SELECT sold_count FROM ticket_lots WHERE id=$1', [seed.lotId])).toMatchObject({ sold_count: 1 })
    })
  })

  it('CPFs de teste são válidos no banco', () => { expect(CPFS.length).toBeGreaterThanOrEqual(2) })
})
