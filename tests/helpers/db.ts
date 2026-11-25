import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'

/**
 * Testes de integração: exigem um PostgreSQL DESCARTÁVEL com as migrations aplicadas.
 *   TEST_DATABASE_URL=postgresql://user@localhost:5432/ceo_test pnpm test
 * Sem TEST_DATABASE_URL os arquivos de integração são ignorados.
 * Trava de segurança: o nome do banco precisa conter "test", pois cada teste faz TRUNCATE.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
export const hasTestDb = Boolean(TEST_DATABASE_URL)

if (TEST_DATABASE_URL) {
  const dbName = new URL(TEST_DATABASE_URL).pathname.replace('/', '')
  if (!/test/i.test(dbName)) throw new Error(`Recusando rodar testes em "${dbName}": o nome do banco deve conter "test".`)
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.PG_SSL = 'disable'
  process.env.AUTH_SESSION_SECRET ??= 'x'.repeat(48)
  process.env.MP_WEBHOOK_SECRET = 'segredo-webhook-de-teste'
  process.env.MP_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
  delete process.env.APP_BASE_URL
}

let pool: Pool | null = null
export function db(): Pool {
  pool ??= new Pool({ connectionString: TEST_DATABASE_URL, max: 4 })
  return pool
}
export async function closeDb() { await pool?.end(); pool = null }
export async function resetDb() { await db().query('TRUNCATE organizations CASCADE') }

// CPFs válidos (passam em is_valid_brazilian_cpf)
export const CPFS = ['52998224725', '11144477735', '39053344705', '12345678909', '28400000080']

export interface Seed { orgId: string; eventId: string; lotId: string }

export async function seedEvent(opts: { status?: string; startsAt?: string; capacity?: number; withToken?: boolean } = {}): Promise<Seed> {
  const { encryptMercadoPagoToken, tokenKeyId } = await import('@/lib/mp-tokens')
  const org = await db().query<{ id: string }>("INSERT INTO organizations(name) VALUES('Org Teste') RETURNING id")
  const orgId = org.rows[0].id
  const ev = await db().query<{ id: string }>(
    `INSERT INTO events(organization_id,name,starts_at,venue_name,capacity,status)
     VALUES($1,'Evento Teste',$2::timestamptz,'Local',500,$3::event_status) RETURNING id`,
    [orgId, opts.startsAt ?? new Date(Date.now() + 7 * 864e5).toISOString(), opts.status ?? 'published'])
  const eventId = ev.rows[0].id
  const lot = await db().query<{ id: string }>(
    'INSERT INTO ticket_lots(event_id,name,price,capacity) VALUES($1,\'Lote 1\',100,$2) RETURNING id', [eventId, opts.capacity ?? 100])
  if (opts.withToken !== false) {
    await db().query('INSERT INTO mp_contractor_tokens(event_id,organization_id,token_ciphertext,encryption_key_id) VALUES($1,$2,$3,$4)',
      [eventId, orgId, encryptMercadoPagoToken('APP_USR-token-de-teste'), tokenKeyId()])
  }
  return { orgId, eventId, lotId: lot.rows[0].id }
}

/** Pedido pendente com reserva de estoque real (usa reserve_ticket_stock). */
export async function seedPendingOrder(seed: Seed, quantity = 1, cpfStart = 0): Promise<{ orderId: string; amount: number }> {
  const amount = 100 * quantity
  const order = await db().query<{ id: string }>(
    `INSERT INTO orders(organization_id,event_id,lot_id,quantity,amount_total,payment_method)
     VALUES($1,$2,$3,$4,$5,'pix') RETURNING id`, [seed.orgId, seed.eventId, seed.lotId, quantity, amount])
  const orderId = order.rows[0].id
  for (let i = 0; i < quantity; i++) {
    await db().query('INSERT INTO checkout_buyers(order_id,ordinal,cpf,full_name) VALUES($1,$2,$3,$4)',
      [orderId, i + 1, CPFS[cpfStart + i], `Comprador ${i + 1}`])
  }
  await db().query('SELECT reserve_ticket_stock($1,$2)', [orderId, quantity])
  return { orderId, amount }
}

/** Ingresso válido já emitido (pedido pago), para testes de portaria. */
export async function seedTicket(seed: Seed, cpf = CPFS[0], name = 'Fulano de Tal'): Promise<{ id: string; code: string }> {
  const order = await db().query<{ id: string }>(
    `INSERT INTO orders(organization_id,event_id,lot_id,quantity,amount_total,payment_method,status,paid_at)
     VALUES($1,$2,$3,1,100,'pix','paid',now()) RETURNING id`, [seed.orgId, seed.eventId, seed.lotId])
  const participant = await db().query<{ id: string }>(
    'INSERT INTO participants(organization_id,cpf,full_name) VALUES($1,$2,$3) ON CONFLICT(organization_id,cpf) DO UPDATE SET full_name=EXCLUDED.full_name RETURNING id',
    [seed.orgId, cpf, name])
  const ticket = await db().query<{ id: string; public_code: string }>(
    'INSERT INTO tickets(event_id,lot_id,order_id,participant_id,cpf) VALUES($1,$2,$3,$4,$5) RETURNING id,public_code',
    [seed.eventId, seed.lotId, order.rows[0].id, participant.rows[0].id, cpf])
  return { id: ticket.rows[0].id, code: ticket.rows[0].public_code }
}

export const uuid = () => randomUUID()
