import { createHash } from 'node:crypto'
import { query } from '@/lib/db'
import type { SessionUser } from '@/lib/session'

function hashIp(ip: string | null): string | null {
  const secret = process.env.AUTH_SESSION_SECRET
  if (!ip || !secret) return null
  return createHash('sha256').update(`${secret}:${ip}`).digest('hex')
}

export async function audit(request: Request, action: string, actor: SessionUser | null, details: { eventId?: string | null; targetType?: string; targetId?: string; metadata?: Record<string, unknown> } = {}) {
  await query(`INSERT INTO security_audit_log(organization_id,event_id,actor_user_id,action,target_type,target_id,metadata,ip_hash)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`, [actor?.organizationId ?? null, details.eventId ?? actor?.eventId ?? null, actor?.id ?? null, action, details.targetType ?? null, details.targetId ?? null, JSON.stringify(details.metadata ?? {}), hashIp(request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? request.headers.get('x-real-ip'))])
}
