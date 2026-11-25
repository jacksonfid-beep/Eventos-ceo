import { getSession } from '@/lib/session'
import { query } from '@/lib/db'
import { canAccessEvent, jsonError, sameOriginOrError } from '@/lib/authorization'
import { brasiliaLocalDateTimeToIso, isValidBrasiliaLocalDateTime } from '@/lib/horario-brasilia'
import { encryptMercadoPagoToken, tokenKeyId } from '@/lib/mp-tokens'
import { isValidCnpj, isUuid, normalizeCnpj } from '@/lib/validation'
import { parseEventLogo } from '@/lib/event-logo'

export const runtime = 'nodejs'
type RouteContext = { params: Promise<{ eventId: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  if (!user || !canAccessEvent(user, eventId)) return jsonError('Evento não autorizado.', user ? 403 : 401)
  try {
    const result = user.role === 'SUPER_ADMIN'
      ? await query(`SELECT e.id,e.organization_id AS "organizationId",e.name,e.slug,e.category,e.logo_url AS "logoUrl",
          e.starts_at AS "startsAt",e.ends_at AS "endsAt",e.sales_cutoff_at AS "salesCutoffAt",e.expires_at AS "expiresAt",
          e.final_report_generated_at AS "finalReportGeneratedAt",e.platform_fee_percent AS "platformFeePercent",
          e.mp_collector_id AS "mpCollectorId",e.contractor_cnpj AS "contractorCnpj",e.bar_module_enabled AS "barModuleEnabled",
          e.status::text AS status,e.capacity,e.venue_name AS "venueName",e.venue_address AS "venueAddress",e.timezone,
          COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
            'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active) ORDER BY l.created_at)
            FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
        FROM events e WHERE e.id=$1`, [eventId])
      : await query(`SELECT e.id,e.name,e.slug,e.category,e.logo_url AS "logoUrl",e.starts_at AS "startsAt",e.ends_at AS "endsAt",
          e.sales_cutoff_at AS "salesCutoffAt",e.expires_at AS "expiresAt",e.final_report_generated_at AS "finalReportGeneratedAt",
          e.bar_module_enabled AS "barModuleEnabled",e.status::text AS status,e.capacity,e.venue_name AS "venueName",
          e.venue_address AS "venueAddress",e.timezone,
          COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
            'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active) ORDER BY l.created_at)
            FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
        FROM events e WHERE e.id=$1 AND e.organization_id=$2 AND ($3::uuid IS NULL OR e.id=$3)`, [eventId,user.organizationId,user.eventId])
    if (!result.rowCount) return jsonError('Evento não encontrado ou fora do escopo deste login.', 404)
    return Response.json({ event: result.rows[0] })
  } catch (error) {
    console.error('Erro ao consultar evento:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Dados do evento indisponíveis.', 503)
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin pode alterar a configuração do evento.', user ? 403 : 401)
  try {
    const body = await request.json() as Record<string, unknown>
    const cutoff = typeof body.salesCutoffAt === 'string' && body.salesCutoffAt ? (isValidBrasiliaLocalDateTime(body.salesCutoffAt) ? brasiliaLocalDateTimeToIso(body.salesCutoffAt) : false) : null
    const expires = typeof body.expiresAt === 'string' && body.expiresAt ? (isValidBrasiliaLocalDateTime(body.expiresAt) ? brasiliaLocalDateTimeToIso(body.expiresAt) : false) : null
    const fee = Number(body.platformFeePercent)
    const cnpj = normalizeCnpj(body.contractorCnpj)
    const collectorId = typeof body.mpCollectorId === 'string' ? body.mpCollectorId.trim() : ''
    const token = typeof body.contractorAccessToken === 'string' ? body.contractorAccessToken.trim() : ''
    const logoProvided = Object.prototype.hasOwnProperty.call(body, 'logoUrl')
    const logoUrl = logoProvided ? parseEventLogo(body.logoUrl) : null
    if (cutoff === false || expires === false || !Number.isFinite(fee) || fee < 0 || fee > 100 || (cnpj && !isValidCnpj(cnpj)) || (collectorId && !/^\d{1,20}$/.test(collectorId)) || token.length > 4096 || logoUrl === false) {
      return jsonError('Horários inválidos (use Brasília), comissão deve ficar entre 0 e 100%, CNPJ, ID da conta Mercado Pago ou logo inválidos.', 400)
    }
    const updated = await query(`UPDATE events SET sales_cutoff_at=$2,expires_at=$3,platform_fee_percent=$4,
      contractor_cnpj=$5,mp_collector_id=$6,bar_module_enabled=$7,
      logo_url=CASE WHEN $8 THEN $9 ELSE logo_url END,updated_at=now()
      WHERE id=$1 AND status::text<>'encerrado' RETURNING id`,
      [eventId,cutoff,expires,fee,cnpj||null,collectorId||null,body.barModuleEnabled===true,logoProvided,logoUrl])
    if (!updated.rowCount) return jsonError('Evento não encontrado ou já encerrado.', 404)
    if (token) {
      const envelope = encryptMercadoPagoToken(token)
      await query(`INSERT INTO mp_contractor_tokens(event_id,organization_id,token_ciphertext,encryption_key_id)
        SELECT e.id,e.organization_id,$2,$3 FROM events e WHERE e.id=$1
        ON CONFLICT (event_id) DO UPDATE SET token_ciphertext=EXCLUDED.token_ciphertext,
          encryption_key_id=EXCLUDED.encryption_key_id,encrypted_at=now(),updated_at=now()`, [eventId,envelope,tokenKeyId()])
    }
    return Response.json({ ok: true, tokenSaved: !!token })
  } catch (error) {
    console.error('Erro ao salvar configuração:', error instanceof Error ? error.message : 'erro interno')
    return jsonError(error instanceof Error && error.message.includes('MP_TOKEN_ENCRYPTION_KEY') ? error.message : 'Não foi possível salvar a configuração do evento.', 503)
  }
}
