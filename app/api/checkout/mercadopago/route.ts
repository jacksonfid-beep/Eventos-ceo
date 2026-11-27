import { inTransaction, query } from '@/lib/db'
import { decryptMercadoPagoToken } from '@/lib/mp-tokens'
import { isValidCpf, isUuid, normalizeCpf } from '@/lib/validation'
import { jsonError } from '@/lib/authorization'
import { buildPaymentMethodsPreference, type MercadoPagoPaymentMethod } from '@/lib/mercadopago-payment-methods'
import { createCustomerAccessToken } from '@/lib/customer-access'
import { checkoutRateLimited } from '@/lib/checkout-rate-limit'

export const runtime = 'nodejs'

interface Buyer { name?: string; cpf?: string; phone?: string; email?: string }
interface EventCheckoutRow {
  id: string
  organization_id: string
  name: string
  slug: string
  status: string
  sales_cutoff_at: Date | null
  expires_at: Date | null
  ends_at: Date | null
  platform_fee_percent: string | null
  timezone: string
  unit_price: string
  lot_name: string
  capacity: number
  sold_count: number
  reserved_count: number
  event_capacity: number
  event_used: number
  collector_id: string | null
  token_ciphertext: Buffer | null
  is_test: boolean
}

function checkoutMode(): 'disabled' | 'sandbox' | 'production' {
  const mode = process.env.MP_CHECKOUT_MODE ?? 'disabled'
  if (mode === 'sandbox' || mode === 'production') return mode
  return 'disabled'
}

/**
 * Compra simulada de evento de teste: cria pedido, reserva o estoque, aprova o
 * pagamento e emite os ingressos nominais na mesma transação. Sem Mercado Pago.
 */
async function createSimulatedOrder(
  item: EventCheckoutRow,
  lotId: string,
  quantity: number,
  buyers: { name: string; cpf: string; phone: string; email: string }[],
  paymentMethod: 'pix' | 'credit_card',
) {
  const feePercent = Number(item.platform_fee_percent ?? 0)
  const unitPrice = Number(item.unit_price)
  const totalCents = (Number.isFinite(unitPrice) && unitPrice > 0 ? Math.round(unitPrice * 100) : 0) * quantity
  const total = totalCents / 100
  const fee = Number.isFinite(feePercent) && feePercent > 0 && feePercent <= 100 ? Math.round(totalCents * feePercent / 100) / 100 : 0
  const customerAccess = createCustomerAccessToken()
  const orderId = await inTransaction(async (client) => {
    const inserted = await client.query<{ id: string }>(`INSERT INTO orders(organization_id,event_id,lot_id,quantity,amount_total,platform_fee_percent,platform_fee_amount,payment_method,status,customer_access_token_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9) RETURNING id`, [item.organization_id, item.id, lotId, quantity, total, feePercent || 0, fee, paymentMethod, customerAccess.hash])
    const id = inserted.rows[0].id
    for (let index = 0; index < buyers.length; index++) {
      const buyer = buyers[index]
      await client.query(`INSERT INTO checkout_buyers(order_id,ordinal,cpf,full_name,phone,email,marketing_consent,privacy_notice_accepted_at)
        VALUES($1,$2,$3,$4,$5,$6,FALSE,now())`, [id, index + 1, buyer.cpf, buyer.name, buyer.phone || null, buyer.email || null])
    }
    await client.query('SELECT reserve_ticket_stock($1,$2)', [id, quantity])
    await client.query('SELECT confirm_ticket_stock($1)', [id])
    for (const buyer of buyers) {
      const participant = await client.query<{ id: string }>(`INSERT INTO participants(organization_id,cpf,full_name,phone,email,marketing_consent,marketing_consent_at)
        VALUES($1,$2,$3,$4,$5,FALSE,NULL)
        ON CONFLICT(organization_id,cpf) DO UPDATE SET full_name=EXCLUDED.full_name,phone=COALESCE(EXCLUDED.phone,participants.phone),email=COALESCE(EXCLUDED.email,participants.email)
        RETURNING id`, [item.organization_id, buyer.cpf, buyer.name, buyer.phone || null, buyer.email || null])
      await client.query('INSERT INTO tickets(event_id,lot_id,order_id,participant_id,cpf) VALUES($1,$2,$3,$4,$5)', [item.id, lotId, id, participant.rows[0].id, buyer.cpf])
    }
    await client.query("UPDATE orders SET provider_reference=$2, updated_at=now() WHERE id=$1", [id, `TESTE-${id}`])
    return id
  })
  return {
    orderId,
    checkoutUrl: `/ingresso/confirmacao?pedido=${encodeURIComponent(orderId)}&token=${encodeURIComponent(customerAccess.token)}`,
    currency: 'BRL',
    paymentMethod,
    mode: 'test' as const,
  }
}

export async function POST(request: Request) {
  let orderId: string | null = null
  try {
    const body = await request.json() as { eventId?: string; lotId?: string; quantity?: number; buyers?: Buyer[]; consent?: boolean; paymentMethod?: string }
    const quantity = Number(body.quantity)
    if (!isUuid(body.eventId) || !isUuid(body.lotId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 8 || !Array.isArray(body.buyers) || body.buyers.length !== quantity || body.consent !== true) {
      return jsonError('Pedido inválido: confira evento, lote, quantidade, titulares e aceite.', 400)
    }
    const buyers = body.buyers.map((buyer) => ({ name: String(buyer.name ?? '').trim(), cpf: normalizeCpf(buyer.cpf), phone: String(buyer.phone ?? '').trim(), email: String(buyer.email ?? '').trim() }))
    if (buyers.some((buyer) => !buyer.name || buyer.name.length > 180 || !isValidCpf(buyer.cpf) || buyer.phone.length > 40 || buyer.email.length > 254)) return jsonError('Cada ingresso exige nome e CPF válido; confira também telefone e e-mail.', 400)
    if (new Set(buyers.map((buyer) => buyer.cpf)).size !== buyers.length) return jsonError('Cada ingresso deve ter um CPF diferente.', 400)
    if (await checkoutRateLimited(request, buyers.map((buyer) => buyer.cpf))) {
      return Response.json({ error: 'Muitas tentativas de compra. Aguarde alguns minutos e tente novamente.', code: 'CHECKOUT_RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': '600', 'Cache-Control': 'no-store' } })
    }
    const paymentMethod = body.paymentMethod === 'credit_card' ? 'credit_card' : body.paymentMethod === 'pix' ? 'pix' : null
    if (!paymentMethod) return jsonError('Forma de pagamento inválida.', 400)

    // Pagamentos ficam desligados por padrão. Sandbox exige uma URL de teste;
    // cobranças reais requerem dois sinalizadores explícitos no servidor.
    const mode = checkoutMode()

    const event = await query<EventCheckoutRow>(`SELECT e.id,e.organization_id,e.name,e.slug,e.status::text AS status,e.sales_cutoff_at,e.expires_at,e.ends_at,
      e.platform_fee_percent,e.timezone,l.price AS unit_price,l.name AS lot_name,l.capacity,l.sold_count,l.reserved_count,
      e.capacity AS event_capacity,
      COALESCE((SELECT sum(all_lots.sold_count + all_lots.reserved_count) FROM ticket_lots all_lots WHERE all_lots.event_id=e.id),0)::int AS event_used,
      e.mp_collector_id AS collector_id,t.token_ciphertext,e.is_test
      FROM events e JOIN ticket_lots l ON l.event_id=e.id
      LEFT JOIN mp_contractor_tokens t ON t.event_id=e.id
      WHERE e.id=$1 AND l.id=$2 AND l.active=TRUE`, [body.eventId, body.lotId])
    if (!event.rowCount) return jsonError('Evento ou lote indisponível.', 404)
    const item = event.rows[0]
    const now = Date.now()
    if (item.status !== 'published' || (item.expires_at && new Date(item.expires_at).getTime() <= now) || (item.ends_at && new Date(item.ends_at).getTime() <= now)) return jsonError('Evento encerrado.', 409, 'EVENTO_ENCERRADO')
    if (item.sales_cutoff_at && now > new Date(item.sales_cutoff_at).getTime()) return jsonError('Vendas online encerradas.', 409, 'VENDAS_ENCERRADAS')
    if (item.timezone !== 'America/Sao_Paulo') return jsonError('O evento não está configurado no fuso oficial America/Sao_Paulo.', 409)
    if (item.sold_count + item.reserved_count + quantity > item.capacity || item.event_used + quantity > item.event_capacity) return jsonError('Estoque insuficiente.', 409)

    // Evento de teste: a aprovação é simulada localmente. Nunca chama o Mercado
    // Pago, não cobra nada e só vale para eventos criados com is_test=TRUE.
    if (item.is_test === true) {
      const simulated = await createSimulatedOrder(item, body.lotId as string, quantity, buyers, paymentMethod)
      return Response.json(simulated, { status: 201 })
    }

    if (mode === 'disabled') return jsonError('Checkout desativado. Nenhuma cobrança foi iniciada.', 503, 'MP_CHECKOUT_DISABLED')
    if (mode === 'production' && process.env.MP_ALLOW_REAL_PAYMENTS !== 'true') return jsonError('Cobranças reais não estão autorizadas neste ambiente.', 503, 'MP_REAL_PAYMENTS_NOT_AUTHORIZED')
    if (!item.collector_id || !item.token_ciphertext) return jsonError('A conta Mercado Pago do contratante ainda não está conectada.', 503, 'MP_CONTA_NAO_CONFIGURADA')

    const feePercent = Number(item.platform_fee_percent ?? 0)
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) return jsonError('Percentual de plataforma inválido.', 503)
    const unitPrice = Number(item.unit_price)
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return jsonError('O lote precisa ter preço maior que zero para usar este checkout.', 409)
    const totalCents = Math.round(unitPrice * 100) * quantity
    const platformFeeCents = Math.round(totalCents * feePercent / 100)
    const total = totalCents / 100
    // Checkout Pro usa `marketplace_fee` (não `application_fee`, reservado a /v1/payments).
    const marketplaceFee = platformFeeCents / 100
    const sellerToken = decryptMercadoPagoToken(item.token_ciphertext)
    const appUrl = process.env.APP_BASE_URL
    const storedClient = process.env.MP_CLIENT_ID ? null : await query<{ client_id: string }>('SELECT client_id FROM platform_mp_credentials WHERE singleton=TRUE')
    const platformClientId = process.env.MP_CLIENT_ID ?? storedClient?.rows[0]?.client_id
    if (!appUrl || !platformClientId) return jsonError('MP_CLIENT_ID e APP_BASE_URL devem ser configurados antes de iniciar o checkout.', 503, 'MP_CONFIGURACAO_PENDENTE')
    let appOrigin: URL
    try {
      appOrigin = new URL(appUrl)
    } catch {
      return jsonError('APP_BASE_URL inválida.', 503, 'MP_CONFIGURACAO_PENDENTE')
    }
    if (mode === 'production' && appOrigin.protocol !== 'https:') return jsonError('Cobranças reais exigem APP_BASE_URL em HTTPS.', 503, 'MP_CONFIGURACAO_PENDENTE')
    const baseUrl = appOrigin.toString().replace(/\/$/, '')

    // A API do vendedor informa os tipos de pagamento disponíveis nessa conta.
    // A preferência exclui as categorias incompatíveis com a opção escolhida.
    const methodsResponse = await fetch('https://api.mercadopago.com/v1/payment_methods', {
      headers: { authorization: `Bearer ${sellerToken}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000),
    })
    const methods = await methodsResponse.json().catch(() => null) as MercadoPagoPaymentMethod[] | null
    if (!methodsResponse.ok || !Array.isArray(methods)) return jsonError('Não foi possível consultar os meios de pagamento da conta do evento.', 503, 'MP_METODOS_INDISPONIVEIS')
    const paymentMethods = buildPaymentMethodsPreference(methods, paymentMethod)
    if (!paymentMethods) return jsonError(paymentMethod === 'pix' ? 'Pix não está ativo na conta do evento.' : 'Cartão de crédito não está ativo na conta do evento.', 409, 'MP_METODO_INDISPONIVEL')

    const customerAccess = createCustomerAccessToken()
    const created = await inTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(`INSERT INTO orders(organization_id,event_id,lot_id,quantity,amount_total,platform_fee_percent,platform_fee_amount,payment_method,status,customer_access_token_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9) RETURNING id`, [item.organization_id, item.id, body.lotId, quantity, total, feePercent, marketplaceFee, paymentMethod, customerAccess.hash])
      const id = inserted.rows[0].id
      for (let index = 0; index < buyers.length; index++) {
        const buyer = buyers[index]
        await client.query(`INSERT INTO checkout_buyers(order_id,ordinal,cpf,full_name,phone,email,marketing_consent,privacy_notice_accepted_at)
          VALUES($1,$2,$3,$4,$5,$6,FALSE,now())`, [id, index + 1, buyer.cpf, buyer.name, buyer.phone || null, buyer.email || null])
      }
      await client.query('SELECT reserve_ticket_stock($1,$2)', [id, quantity])
      return id
    })
    orderId = created

    const preference = {
      items: [{ id: body.lotId, title: `${item.name} — ${item.lot_name}`, currency_id: 'BRL', quantity, unit_price: unitPrice }],
      marketplace_fee: marketplaceFee,
      payment_methods: paymentMethods,
      external_reference: created,
      notification_url: `${baseUrl}/api/webhooks/mercadopago?eventId=${encodeURIComponent(item.id)}`,
      back_urls: {
        success: `${baseUrl}/ingresso/confirmacao?pedido=${encodeURIComponent(created)}&token=${encodeURIComponent(customerAccess.token)}`,
        pending: `${baseUrl}/evento/${encodeURIComponent(item.slug)}?pagamento=pendente`,
        failure: `${baseUrl}/evento/${encodeURIComponent(item.slug)}?pagamento=erro`,
      },
      auto_return: 'approved',
      statement_descriptor: 'EVENTOS',
      metadata: { event_id: item.id, order_id: created, collector_id: item.collector_id, requested_payment_method: paymentMethod },
    }
    const mpResponse = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST', headers: { authorization: `Bearer ${sellerToken}`, 'content-type': 'application/json' }, body: JSON.stringify(preference), cache: 'no-store', signal: AbortSignal.timeout(15_000),
    })
    const mpData = await mpResponse.json().catch(() => ({})) as { id?: string; init_point?: string; sandbox_init_point?: string; message?: string }
    const checkoutUrl = mode === 'sandbox' ? mpData.sandbox_init_point : mpData.init_point
    if (!mpResponse.ok || !mpData.id || !checkoutUrl) {
      await query('SELECT release_ticket_stock($1)', [created]).catch(() => undefined)
      orderId = null
      return jsonError(mode === 'sandbox' ? 'O Mercado Pago não retornou checkout de teste; a reserva foi liberada.' : 'O Mercado Pago não aceitou a preferência; a reserva foi liberada.', 502, 'MP_PREFERENCE_FAILED')
    }
    await query('UPDATE orders SET provider_reference=$2, updated_at=now() WHERE id=$1', [created, mpData.id])
    return Response.json({ orderId: created, checkoutUrl, currency: 'BRL', paymentMethod, mode }, { status: 201 })
  } catch (error) {
    if (orderId) await query('SELECT release_ticket_stock($1)', [orderId]).catch(() => undefined)
    const message = error instanceof Error ? error.message : 'erro interno'
    if ((error as { code?: string } | null)?.code === '23505') return jsonError('Este CPF já possui ingresso neste evento. Em evento de teste, use o botão "Gerar CPF de teste" a cada compra.', 409, 'CPF_JA_POSSUI_INGRESSO')
    if (/Vendas encerradas/.test(message)) return jsonError('Vendas online encerradas.', 409, 'VENDAS_ENCERRADAS')
    if (/Evento expirado ou fechado|Evento expirado/.test(message)) return jsonError('Evento encerrado.', 409, 'EVENTO_ENCERRADO')
    console.error('Erro no checkout Mercado Pago:', message)
    return jsonError('Checkout indisponível. Verifique banco e configuração do servidor.', 503)
  }
}
