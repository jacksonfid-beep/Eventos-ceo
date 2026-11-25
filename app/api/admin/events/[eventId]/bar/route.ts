import { inTransaction, query } from '@/lib/db'
import { getSession } from '@/lib/session'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'
type RouteContext = { params: Promise<{ eventId: string }> }

async function authorize(eventId: string, allowHistoricalRead = false) {
  if (!isUuid(eventId)) return { user: null, error: jsonError('Identificador de evento inválido.', 400) }
  const user = await getSession()
  if (!user || !canAccessEvent(user, eventId) || !hasPermission(user, 'bar.operate') || !['SUPER_ADMIN','CONTRATANTE','PORTARIA_BAR'].includes(user.role)) return { user: null, error: jsonError('Sem acesso a este caixa.', user ? 403 : 401) }
  const event = await query<{ bar_module_enabled: boolean; status: string; name: string }>(`SELECT bar_module_enabled,status::text AS status,name FROM events WHERE id=$1 AND ($2::text='SUPER_ADMIN' OR organization_id=$3)`, [eventId,user.role,user.organizationId])
  if (!event.rowCount) return { user: null, error: jsonError('Evento não encontrado.', 404) }
  const closed = ['encerrado','finished','cancelled'].includes(event.rows[0].status)
  if (!event.rows[0].bar_module_enabled && !(allowHistoricalRead && user.role === 'SUPER_ADMIN')) return { user: null, error: jsonError('Módulo Bar & Fichas desativado para este evento.', 403) }
  if (closed && !(allowHistoricalRead && user.role === 'SUPER_ADMIN')) return { user: null, error: jsonError('Evento encerrado. Caixa bloqueado para novas operações.', 409) }
  return { user, event: event.rows[0] }
}

export async function GET(_request: Request,{params}:RouteContext) {
  const {eventId}=await params
  const auth=await authorize(eventId,true)
  if(auth.error) return auth.error
  try {
    const readOnly=['encerrado','finished','cancelled'].includes(auth.event.status)||!auth.event.bar_module_enabled
    const [products, orders, closure] = await Promise.all([
      query(`SELECT id,name,description,price,active FROM bar_products WHERE event_id=$1 ORDER BY name`,[eventId]),
      query(`SELECT bo.id,bo.created_at AS "createdAt",bo.amount_total AS "amountTotal",bo.payment_method AS "paymentMethod",bo.status::text AS status,
        u.username AS caixa,COALESCE(json_agg(json_build_object('name',bp.name,'quantity',bi.quantity,'price',bi.unit_price) ORDER BY bp.name) FILTER (WHERE bi.id IS NOT NULL),'[]') AS items
        FROM bar_orders bo LEFT JOIN event_users u ON u.id=bo.created_by_user_id LEFT JOIN bar_order_items bi ON bi.bar_order_id=bo.id LEFT JOIN bar_products bp ON bp.id=bi.product_id
        WHERE bo.event_id=$1 AND ($2::boolean OR bo.created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
        GROUP BY bo.id,u.username ORDER BY bo.created_at DESC LIMIT 80`,[eventId,readOnly]),
      query(`SELECT id,closed_at AS "closedAt",cash_expected AS "cashExpected",cash_declared AS "cashDeclared",pix_total AS "pixTotal",card_total AS "cardTotal",total_sales AS "totalSales"
        FROM bar_cash_closures WHERE event_id=$1 ORDER BY closed_at DESC LIMIT 1`,[eventId]),
    ])
    const totals = await query(`SELECT COALESCE(SUM(amount_total) FILTER(WHERE status='paid'),0) AS total,
      COALESCE(SUM(amount_total) FILTER(WHERE status='paid' AND payment_method='pix'),0) AS pix,
      COALESCE(SUM(amount_total) FILTER(WHERE status='paid' AND payment_method='credit_card'),0) AS card,
      COALESCE(SUM(amount_total) FILTER(WHERE status='paid' AND payment_method='cash'),0) AS cash
      FROM bar_orders WHERE event_id=$1 AND ($2::boolean OR created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`,[eventId,readOnly])
    return Response.json({event:auth.event,products:products.rows,orders:orders.rows,totals:totals.rows[0],lastClosure:closure.rows[0]??null,cashier:auth.user?.username??'Super Admin',readOnly})
  } catch (error) {
    console.error('Erro ao carregar bar:',error instanceof Error?error.message:'erro interno')
    return jsonError('Caixa indisponível.',503)
  }
}

export async function POST(request:Request,{params}:RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const {eventId}=await params
  const auth=await authorize(eventId)
  if(auth.error) return auth.error
  try {
    const body=await request.json() as {action?:string;name?:string;description?:string;price?:number;items?:{productId:string;quantity:number}[];paymentMethod?:string;cashReceived?:number;cashDeclared?:number}
    if(body.action==='product') {
      if(auth.user?.role==='PORTARIA_BAR') return jsonError('Somente gestão do evento pode cadastrar produtos.',403)
      const name=body.name?.trim()??'';const price=Number(body.price)
      if(!name||name.length>120||!Number.isFinite(price)||price<0) return jsonError('Informe nome e preço válidos.',400)
      const result=await query(`INSERT INTO bar_products(organization_id,event_id,name,description,price)
        SELECT e.organization_id,e.id,$2,$3,$4 FROM events e WHERE e.id=$1 RETURNING id,name,price,active`,[eventId,name,body.description?.slice(0,240)??null,price])
      return Response.json({product:result.rows[0]},{status:201})
    }
    if(body.action==='close') {
      if(!auth.user || !['SUPER_ADMIN','CONTRATANTE'].includes(auth.user.role)) return jsonError('Somente a gestão pode fechar o caixa.',403)
      const declared=Number(body.cashDeclared)
      if(!Number.isFinite(declared)||declared<0) return jsonError('Informe o valor contado em dinheiro.',400)
      const closure=await inTransaction(async(client)=>{
        const event=await client.query<{status:string}>(`SELECT status::text AS status FROM events WHERE id=$1 FOR UPDATE`,[eventId])
        if(!event.rowCount||['encerrado','finished','cancelled'].includes(event.rows[0].status)) throw new Error('EVENT_CLOSED')
        const sums=await client.query<{cash:string;pix:string;card:string;total:string}>(`SELECT COALESCE(SUM(amount_total) FILTER(WHERE payment_method='cash'),0)::numeric AS cash,
          COALESCE(SUM(amount_total) FILTER(WHERE payment_method='pix'),0)::numeric AS pix,
          COALESCE(SUM(amount_total) FILTER(WHERE payment_method='credit_card'),0)::numeric AS card,
          COALESCE(SUM(amount_total),0)::numeric AS total FROM bar_orders WHERE event_id=$1 AND status='paid'
          AND created_at > COALESCE((SELECT MAX(closed_at) FROM bar_cash_closures WHERE event_id=$1),'1970-01-01'::timestamptz)`,[eventId])
        const sum=sums.rows[0]
        const saved=await client.query(`INSERT INTO bar_cash_closures(organization_id,event_id,closed_by_user_id,cash_expected,cash_declared,pix_total,card_total,total_sales)
          SELECT e.organization_id,e.id,$2,$3,$4,$5,$6,$7 FROM events e WHERE e.id=$1 RETURNING id,closed_at AS "closedAt",cash_expected AS "cashExpected",cash_declared AS "cashDeclared",pix_total AS "pixTotal",card_total AS "cardTotal",total_sales AS "totalSales"`,
          [eventId,auth.user?.role==='SUPER_ADMIN'?null:auth.user?.id,Number(sum.cash),declared,Number(sum.pix),Number(sum.card),Number(sum.total)])
        return saved.rows[0]
      })
      return Response.json({closure})
    }
    if(body.action!=='sale'||!Array.isArray(body.items)||!body.items.length||body.items.length>20) return jsonError('Operação de caixa inválida.',400)
    if(!['pix','credit_card','cash'].includes(body.paymentMethod??'')) return jsonError('Forma de pagamento inválida.',400)
    const items=body.items.map((item)=>({productId:String(item.productId),quantity:Number(item.quantity)}))
    if(items.some((item)=>!isUuid(item.productId)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>50)) return jsonError('ID ou quantidade de produto inválida.',400)
    const result=await inTransaction(async(client)=>{
      const event=await client.query<{status:string}>(`SELECT status::text AS status FROM events WHERE id=$1 FOR UPDATE`,[eventId])
      if(!event.rowCount||['encerrado','finished','cancelled'].includes(event.rows[0].status)) throw new Error('EVENT_CLOSED')
      const ids=items.map((item)=>item.productId)
      const products=await client.query<{id:string;name:string;price:string}>(`SELECT id,name,price FROM bar_products WHERE event_id=$1 AND active=TRUE AND id=ANY($2::uuid[]) FOR UPDATE`,[eventId,ids])
      if(products.rowCount!==new Set(ids).size) throw new Error('PRODUCT_UNAVAILABLE')
      let totalCents=0
      for(const item of items){const product=products.rows.find((row)=>row.id===item.productId)!;totalCents+=Math.round(Number(product.price)*100)*item.quantity}
      const total=totalCents/100
      const received=Number(body.cashReceived??0)
      if(body.paymentMethod==='cash'&&(!Number.isFinite(received)||received<total)) throw new Error('CASH_SHORT')
      const order=await client.query<{id:string}>(`INSERT INTO bar_orders(organization_id,event_id,created_by_user_id,status,amount_total,payment_method,paid_at,cash_received,change_due)
        SELECT e.organization_id,e.id,$2,'paid',$3,$4,now(),$5,$6 FROM events e WHERE e.id=$1 RETURNING id`,[eventId,auth.user?.role==='SUPER_ADMIN'?null:auth.user?.id,total,body.paymentMethod,body.paymentMethod==='cash'?received:null,body.paymentMethod==='cash'?received-total:null])
      const issued:{code:string;productName:string}[]=[]
      for(const item of items){
        const product=products.rows.find((row)=>row.id===item.productId)!
        const amount=Math.round(Number(product.price)*100)*item.quantity/100
        const line=await client.query<{id:string}>(`INSERT INTO bar_order_items(event_id,bar_order_id,product_id,quantity,unit_price,line_total)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[eventId,order.rows[0].id,item.productId,item.quantity,product.price,amount])
        const vouchers=await client.query<{code:string}>(`INSERT INTO bar_vouchers(event_id,order_item_id,quantity)
          SELECT $1,$2,1 FROM generate_series(1,$3) RETURNING code`,[eventId,line.rows[0].id,item.quantity])
        for(const voucher of vouchers.rows) issued.push({code:voucher.code,productName:product.name})
      }
      return {orderId:order.rows[0].id,total,change:body.paymentMethod==='cash'?received-total:0,vouchers:issued,eventName:auth.event?.name??'Evento',cashier:auth.user?.username??'Super Admin'}
    })
    return Response.json(result,{status:201})
  } catch(error) {
    const message=error instanceof Error?error.message:''
    if(message==='PRODUCT_UNAVAILABLE') return jsonError('Um ou mais produtos não estão ativos.',409)
    if(message==='CASH_SHORT') return jsonError('Valor recebido insuficiente.',400)
    if(message==='EVENT_CLOSED') return jsonError('Evento encerrado; não é possível registrar novas operações.',409)
    console.error('Falha no PDV bar:',message||'erro interno')
    return jsonError('Não foi possível concluir a operação do caixa.',503)
  }
}
