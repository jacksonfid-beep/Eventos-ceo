import { randomBytes } from 'node:crypto'
import { getSession, hashPassword } from '@/lib/session'
import { query } from '@/lib/db'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'
import { defaultPermissions, ORGANIZATION_PERMISSIONS, type OrganizationPermission } from '@/lib/organization-access'
import { audit } from '@/lib/audit'

export const runtime = 'nodejs'
type RouteContext = { params: Promise<{ eventId: string }> }

async function scopedEvent(eventId: string, user: Awaited<ReturnType<typeof getSession>>) {
  if (!user || !canAccessEvent(user, eventId)) return null
  const result = await query<{ organization_id: string; status: string; slug: string | null; expires_at: Date | null; organization_document: string | null }>(`SELECT e.organization_id,e.status::text AS status,e.slug,e.expires_at,o.document_number AS organization_document FROM events e JOIN organizations o ON o.id=e.organization_id WHERE e.id=$1 AND ($2::text='SUPER_ADMIN' OR (e.organization_id=$3 AND ($4::uuid IS NULL OR e.id=$4)))`, [eventId,user.role,user.organizationId,user.eventId])
  return result.rows[0] ?? null
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { eventId } = await params
  const user = await getSession()
  if (!isUuid(eventId) || !user || !['SUPER_ADMIN', 'CONTRATANTE'].includes(user.role) || !hasPermission(user, 'users.manage')) return jsonError('Sem permissão para consultar usuários.', user ? 403 : 401)
  try {
    const event = await scopedEvent(eventId, user)
    if (!event) return jsonError('Evento não encontrado ou não autorizado.', 404)
    const result = await query(`SELECT id,username,email,role::text AS role,access_type AS "accessType",active,starts_at AS "startsAt",expires_at AS "expiresAt",must_change_password AS "mustChangePassword",permissions,created_at AS "createdAt" FROM event_users WHERE organization_id=$1 AND (event_id=$2 OR (role='CONTRATANTE' AND event_id IS NULL)) ORDER BY created_at DESC`, [event.organization_id,eventId])
    return Response.json({ users: result.rows })
  } catch {
    return jsonError('Usuários indisponíveis.', 503)
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  if (!user || !['SUPER_ADMIN', 'CONTRATANTE'].includes(user.role) || !canAccessEvent(user, eventId) || !hasPermission(user, 'users.manage')) return jsonError('Sem permissão para gerar acesso neste evento.', user ? 403 : 401)
  try {
    const body = await request.json() as { role?: string; email?: string; accessType?: string; permissions?: unknown; expiresAt?: string; username?: string }
    if (body.role !== 'CONTRATANTE' && body.role !== 'PORTARIA_BAR') return jsonError('Papel inválido.', 400)
    if (user.role === 'CONTRATANTE' && body.role !== 'PORTARIA_BAR') return jsonError('O contratante pode gerar somente credenciais PORTARIA_BAR para seu próprio evento.', 403)
    const event = await scopedEvent(eventId, user)
    if (!event || ['encerrado', 'finished', 'cancelled'].includes(event.status) || (event.expires_at && new Date(event.expires_at).getTime() <= Date.now())) return jsonError('Evento indisponível para gerar acesso.', 409)
    const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null
    if (email && (email.length > 240 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return jsonError('Informe um e-mail válido.', 400)
    const accessType = body.accessType === 'FIXED' ? 'FIXED' : 'TEMPORARY'
    if (body.role === 'PORTARIA_BAR' && accessType === 'FIXED') return jsonError('Acesso de portaria deve ser temporário.', 400)
    if (body.role === 'CONTRATANTE' && accessType === 'FIXED' && !event.organization_document) return jsonError('A organização ainda não possui CPF/CNPJ cadastrado.', 409)
    if (accessType === 'FIXED' && body.role === 'CONTRATANTE' && user.role === 'CONTRATANTE') return jsonError('Somente o administrador da plataforma pode criar acessos fixos.', 403)
    const portariaPermissions: readonly OrganizationPermission[] = ['event.view', 'gate.operate', 'bar.operate']
    const requestedPermissions = Array.isArray(body.permissions) ? body.permissions.filter((value): value is OrganizationPermission => typeof value === 'string' && (ORGANIZATION_PERMISSIONS as readonly string[]).includes(value) && !(body.role === 'CONTRATANTE' && value === 'finance.platform.view') && !(body.role === 'PORTARIA_BAR' && !portariaPermissions.includes(value))) : []
    const permissions = requestedPermissions.length ? requestedPermissions : defaultPermissions(body.role as 'CONTRATANTE' | 'PORTARIA_BAR')
    const expiresAt = typeof body.expiresAt === 'string' && body.expiresAt ? new Date(body.expiresAt) : null
    if (accessType === 'TEMPORARY' && expiresAt && Number.isNaN(expiresAt.getTime())) return jsonError('Data de expiração inválida.', 400)
    const suffix = randomBytes(4).toString('hex')
    const slug = event.slug ?? 'evento'
    const generatedUsername = body.role === 'CONTRATANTE' && accessType === 'FIXED' && event.organization_document ? event.organization_document : `${slug}-${body.role === 'CONTRATANTE' ? 'contratante' : 'portaria'}-${suffix}`.slice(0, 80).toLowerCase()
    const username = typeof body.username === 'string' && body.username.trim() && !(body.role === 'CONTRATANTE' && accessType === 'FIXED') ? body.username.trim().toLowerCase() : generatedUsername
    const password = randomBytes(15).toString('base64url')
    const scopedEventId = accessType === 'FIXED' && body.role === 'CONTRATANTE' ? null : eventId
    const created = await query<{ id: string }>(`INSERT INTO event_users(organization_id,event_id,username,email,role,password_hash,access_type,expires_at,must_change_password,permissions) VALUES($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9::jsonb) RETURNING id`, [event.organization_id,scopedEventId,username,email,body.role,hashPassword(password),accessType,expiresAt,JSON.stringify(permissions)])
    await audit(request, 'access.user_created', user, { eventId, targetType: 'event_user', targetId: created.rows[0].id, metadata: { role: body.role, accessType, permissions } }).catch(() => undefined)
    return Response.json({ userId: created.rows[0].id,username,password,role:body.role,accessType,permissions,note:accessType === 'FIXED' ? 'Acesso fixo da organização; a senha é exibida uma única vez.' : 'Acesso temporário; será desativado na expiração ou encerramento do evento.' }, { status: 201 })
  } catch (error) {
    console.error('Erro ao gerar acesso:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Não foi possível gerar o acesso. Verifique se o login já existe.', 503)
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId) || !user || user.role !== 'SUPER_ADMIN' || !canAccessEvent(user, eventId)) return jsonError('Somente o Super Admin pode alterar acessos.', user ? 403 : 401)
  try {
    const body = await request.json() as { userId?: string; active?: boolean; permissions?: unknown; expiresAt?: string | null }
    if (!isUuid(body.userId)) return jsonError('Usuário inválido.', 400)
    const permissions = Array.isArray(body.permissions) ? body.permissions.filter((value): value is OrganizationPermission => typeof value === 'string' && (ORGANIZATION_PERMISSIONS as readonly string[]).includes(value) && value !== 'finance.platform.view') : null
    const expiresAt = body.expiresAt === null ? null : typeof body.expiresAt === 'string' ? new Date(body.expiresAt) : undefined
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return jsonError('Expiração inválida.', 400)
    const updated = await query(`UPDATE event_users SET active=COALESCE($3,active),permissions=COALESCE($4::jsonb,permissions),expires_at=CASE WHEN $5::boolean THEN $6::timestamptz ELSE expires_at END,updated_at=now() WHERE id=$1 AND organization_id=(SELECT organization_id FROM events WHERE id=$2) RETURNING id`, [body.userId,eventId,typeof body.active === 'boolean' ? body.active : null,permissions ? JSON.stringify(permissions) : null,expiresAt !== undefined,expiresAt ?? null])
    if (!updated.rowCount) return jsonError('Usuário não encontrado neste escopo.', 404)
    await audit(request, 'access.user_updated', user, { eventId, targetType: 'event_user', targetId: body.userId, metadata: { active: body.active, permissionsChanged: !!permissions, expirationChanged: expiresAt !== undefined } }).catch(() => undefined)
    return Response.json({ ok: true })
  } catch {
    return jsonError('Não foi possível alterar o acesso.', 503)
  }
}
