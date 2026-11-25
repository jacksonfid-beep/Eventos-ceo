import { createHmac } from 'node:crypto'
import { query } from '@/lib/db'
import { deriveKey } from '@/lib/derived-keys'
import { clientIp } from '@/lib/client-ip'

// Limita a criação de pedidos (que reservam estoque) por IP e por CPF titular,
// para impedir que um único cliente esgote o lote com reservas que nunca pagará.
const WINDOW_MINUTES = 10
const MAX_PER_IP = 6
const MAX_PER_CPF = 4

// O CPF é combinado ao IP: limitar só por CPF deixaria qualquer pessoa travar a
// compra de um CPF alheio. Assim o bloqueio só atinge quem insiste do mesmo IP.
const bucket = (scope: 'ip' | 'cpf', value: string) =>
  createHmac('sha256', deriveKey('rate-limit')).update(`checkout:${scope}\0${value}`).digest('hex')

/** Registra a tentativa e devolve true se o limite da janela foi excedido. */
export async function checkoutRateLimited(request: Request, cpfs: string[]): Promise<boolean> {
  const checks: Array<[string, number]> = [[bucket('ip', clientIp(request)), MAX_PER_IP], ...cpfs.map((cpf): [string, number] => [bucket('cpf', `${cpf}\0${clientIp(request)}`), MAX_PER_CPF])]
  let limited = false
  for (const [hash, max] of checks) {
    const result = await query<{ attempt_count: number }>(`INSERT INTO checkout_attempts(bucket_hash,attempt_count,window_started_at,updated_at)
      VALUES($1,1,now(),now())
      ON CONFLICT(bucket_hash) DO UPDATE SET
        attempt_count=CASE WHEN checkout_attempts.window_started_at <= now()-($2::text || ' minutes')::interval THEN 1 ELSE checkout_attempts.attempt_count+1 END,
        window_started_at=CASE WHEN checkout_attempts.window_started_at <= now()-($2::text || ' minutes')::interval THEN now() ELSE checkout_attempts.window_started_at END,
        updated_at=now()
      RETURNING attempt_count`, [hash, WINDOW_MINUTES])
    if ((result.rows[0]?.attempt_count ?? 0) > max) limited = true
  }
  await query(`DELETE FROM checkout_attempts WHERE bucket_hash IN (
    SELECT bucket_hash FROM checkout_attempts WHERE updated_at < now()-interval '1 day' ORDER BY updated_at LIMIT 100)`).catch(() => undefined)
  return limited
}
