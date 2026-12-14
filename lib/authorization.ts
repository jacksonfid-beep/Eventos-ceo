import type { SessionUser, UserRole } from '@/lib/session'

export function canAccessEvent(user: SessionUser, eventId: string): boolean {
  return user.role === 'SUPER_ADMIN' || (user.eventId !== null && user.eventId === eventId) || (user.role === 'CONTRATANTE' && user.eventId === null && !!user.organizationId)
}

export function isClosedEventStatus(status: string | null | undefined): boolean {
  return ['encerrado', 'finished', 'cancelled'].includes(status ?? '')
}

export function hasPermission(user: SessionUser, permission: string): boolean {
  return user.role === 'SUPER_ADMIN' || user.permissions.includes(permission)
}

export function requireRole(user: SessionUser, roles: UserRole[]): boolean {
  return roles.includes(user.role)
}

export function jsonError(message: string, status: number, code?: string): Response {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status })
}

/**
 * Rejects browser requests from an origin other than the configured app.
 * Requests without Origin remain allowed for server-to-server clients such
 * as cron and provider webhooks; those routes have their own authentication.
 */
export function sameOriginOrError(request: Request): Response | null {
  const origin = request.headers.get('origin')
  if (!origin) return null
  const appBaseUrl = process.env.APP_BASE_URL
  if (!appBaseUrl) return jsonError('APP_BASE_URL não está configurada no servidor.', 503, 'ORIGIN_CONFIGURATION_MISSING')
  try {
    if (new URL(origin).origin !== new URL(appBaseUrl).origin) {
      return jsonError('Origem da requisição não autorizada.', 403, 'ORIGIN_NOT_ALLOWED')
    }
  } catch {
    return jsonError('Configuração de origem inválida.', 503, 'ORIGIN_CONFIGURATION_INVALID')
  }
  return null
}
