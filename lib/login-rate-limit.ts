import { createHmac } from 'node:crypto'
import { query } from '@/lib/db'
import { deriveKey } from './derived-keys'
import { clientIp } from './client-ip'

// Sem bloqueio só por usuário: isso deixaria qualquer pessoa travar o login de
// outra (inclusive do admin) errando a senha de propósito. Os limites são:
//  - usuário + IP: freia tentativa de senha vinda de um mesmo lugar;
//  - IP: freia varredura de muitos usuários a partir de um mesmo lugar.
const WINDOW_MINUTES = 15
const LOCK_MINUTES = 15
const MAX_USER_IP = 8
const MAX_IP = 30

export type Buckets = { userIp: string; ip: string }

function makeHash(scope: 'user-ip' | 'ip', value: string): string {
  return createHmac('sha256', deriveKey('rate-limit')).update(`${scope}\0${value}`).digest('hex')
}

export function loginRateLimitBuckets(username: string, request: Request): Buckets {
  const ip = clientIp(request)
  return { userIp: makeHash('user-ip', `${username}\0${ip}`), ip: makeHash('ip', ip) }
}

export async function getLoginLock(buckets: Buckets): Promise<Date | null> {
  const result = await query<{ locked_until: Date | null }>(`SELECT max(locked_until) AS locked_until
    FROM auth_login_attempts
    WHERE bucket_hash=ANY($1::char(64)[]) AND locked_until>now()`, [[buckets.userIp, buckets.ip]])
  return result.rows[0]?.locked_until ? new Date(result.rows[0].locked_until) : null
}

export async function recordLoginFailure(buckets: Buckets): Promise<void> {
  const entries: Array<[string, number]> = [[buckets.userIp, MAX_USER_IP], [buckets.ip, MAX_IP]]
  for (const [bucketHash, max] of entries) {
    await query(`INSERT INTO auth_login_attempts(bucket_hash,failed_count,window_started_at,locked_until,updated_at)
      VALUES($1,1,now(),NULL,now())
      ON CONFLICT(bucket_hash) DO UPDATE SET
        failed_count=CASE WHEN auth_login_attempts.window_started_at <= now()-($2::text || ' minutes')::interval
          THEN 1 ELSE auth_login_attempts.failed_count+1 END,
        window_started_at=CASE WHEN auth_login_attempts.window_started_at <= now()-($2::text || ' minutes')::interval
          THEN now() ELSE auth_login_attempts.window_started_at END,
        locked_until=CASE WHEN (CASE WHEN auth_login_attempts.window_started_at <= now()-($2::text || ' minutes')::interval
          THEN 1 ELSE auth_login_attempts.failed_count+1 END) >= $3
          THEN now()+($4::text || ' minutes')::interval ELSE NULL END,
        updated_at=now()`, [bucketHash, WINDOW_MINUTES, max, LOCK_MINUTES])
  }
  await query(`DELETE FROM auth_login_attempts
    WHERE bucket_hash IN (
      SELECT bucket_hash FROM auth_login_attempts
      WHERE updated_at < now()-interval '1 day'
      ORDER BY updated_at LIMIT 100
    )`)
}

/** Login válido zera só o contador de usuário+IP; o do IP continua valendo. */
export async function clearLoginFailures(buckets: Buckets): Promise<void> {
  await query('DELETE FROM auth_login_attempts WHERE bucket_hash=$1', [buckets.userIp])
}
