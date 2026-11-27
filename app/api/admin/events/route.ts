import { getSession } from '@/lib/session'
import { query, inTransaction } from '@/lib/db'
import { jsonError, sameOriginOrError } from '@/lib/authorization'
import { brasiliaLocalDateTimeToIso, isValidBrasiliaLocalDateTime } from '@/lib/horario-brasilia'
import { isValidCnpj, isValidCpf, normalizeCnpj, normalizeCpf } from '@/lib/validation'
import { parseEventLogo } from '@/lib/event-logo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getSession()
  if (!user) return jsonError('Sessão necessária.', 401)
  try {
    const result = user.role === 'SUPER_ADMIN'
      ? await query(`SELECT e.id,e.organization_id AS "organizationId",e.name,e.slug,e.category,e.logo_url AS "logoUrl",
            e.starts_at AS "startsAt",e.ends_at AS "endsAt",e.sales_cutoff_at AS "salesCutoffAt",
            e.expires_at AS "expiresAt",e.final_report_generated_at AS "finalReportGeneratedAt",
            e.platform_fee_percent AS "platformFeePercent",e.mp_collector_id AS "mpCollectorId",
            e.contractor_cnpj AS "contractorCnpj",e.bar_module_enabled AS "barModuleEnabled",e.is_test AS "isTest",
            e.status::text AS status,e.capacity,e.venue_name AS "venueName",e.venue_address AS "venueAddress",e.timezone,
            COALESCE((SELECT l.price FROM ticket_lots l WHERE l.event_id=e.id ORDER BY l.created_at LIMIT 1),0) AS "ticketPrice",
            COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
              'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active) ORDER BY l.created_at)
              FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
          FROM events e ORDER BY e.starts_at DESC`)
      : user.eventId
        ? await query(`SELECT e.id,e.name,e.slug,e.logo_url AS "logoUrl",e.starts_at AS "startsAt",e.ends_at AS "endsAt",
              e.sales_cutoff_at AS "salesCutoffAt",e.expires_at AS "expiresAt",e.final_report_generated_at AS "finalReportGeneratedAt",
              e.bar_module_enabled AS "barModuleEnabled",e.status::text AS status,e.capacity,
              e.venue_name AS "venueName",e.timezone,
              COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
                'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active) ORDER BY l.created_at)
                FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
            FROM events e WHERE e.id=$1 AND e.organization_id=$2`, [user.eventId, user.organizationId])
        : user.role === 'CONTRATANTE' && user.organizationId
          ? await query(`SELECT e.id,e.name,e.slug,e.logo_url AS "logoUrl",e.starts_at AS "startsAt",e.ends_at AS "endsAt",
              e.sales_cutoff_at AS "salesCutoffAt",e.expires_at AS "expiresAt",e.final_report_generated_at AS "finalReportGeneratedAt",
              e.bar_module_enabled AS "barModuleEnabled",e.status::text AS status,e.capacity,e.venue_name AS "venueName",e.timezone,
              COALESCE((SELECT l.price FROM ticket_lots l WHERE l.event_id=e.id ORDER BY l.created_at LIMIT 1),0) AS "ticketPrice",
              COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
                'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active) ORDER BY l.created_at)
                FROM ticket_lots l WHERE l.event_id=e.id),'[]'::json) AS lots
            FROM events e WHERE e.organization_id=$1 ORDER BY e.starts_at DESC`, [user.organizationId])
          : { rows: [] }
    return Response.json({ events: result.rows })
  } catch (error) {
    console.error('Erro ao listar eventos:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('Banco indisponível ou schema ainda não aplicado.', 503)
  }
}

export async function POST(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin pode criar eventos.', user ? 403 : 401)
  try {
    const body = await request.json() as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : ''
    const organizationName = typeof body.organizationName === 'string' ? body.organizationName.trim() : ''
    const venueName = typeof body.venueName === 'string' ? body.venueName.trim() : ''
    const logoUrl = parseEventLogo(body.logoUrl)
    const isTest = body.isTest === true
    const organizationPersonType = body.organizationPersonType === 'PF' ? 'PF' : 'PJ'
    const organizationDocument = organizationPersonType === 'PF' ? normalizeCpf(body.organizationDocument ?? body.contractorCpf) : normalizeCnpj(body.organizationDocument ?? body.contractorCnpj)
    const contractorCnpj = organizationPersonType === 'PJ' ? organizationDocument : ''
    const capacity = Number(body.capacity)
    const price = Number(body.price)
    const fee = Number(body.platformFeePercent ?? 0)
    const startsAt = typeof body.startsAt === 'string' && isValidBrasiliaLocalDateTime(body.startsAt) ? brasiliaLocalDateTimeToIso(body.startsAt) : null
    const cutoffAt = typeof body.salesCutoffAt === 'string' && body.salesCutoffAt ? (isValidBrasiliaLocalDateTime(body.salesCutoffAt) ? brasiliaLocalDateTimeToIso(body.salesCutoffAt) : false) : null
    const expiresAt = typeof body.expiresAt === 'string' && body.expiresAt ? (isValidBrasiliaLocalDateTime(body.expiresAt) ? brasiliaLocalDateTimeToIso(body.expiresAt) : false) : null
    const invalid: string[] = []
    if (!name) invalid.push('nome')
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) invalid.push('slug')
    if (!organizationName) invalid.push('organização')
    // Em evento de teste o documento do titular é opcional; se vier, precisa ser válido.
    if (!(isTest && !organizationDocument) && (!organizationDocument || (organizationPersonType === 'PF' ? !isValidCpf(organizationDocument) : !isValidCnpj(organizationDocument)))) invalid.push(organizationPersonType === 'PF' ? 'CPF do titular' : 'CNPJ do titular')
    if (!venueName) invalid.push('local')
    if (!Number.isInteger(capacity) || capacity < 1) invalid.push('capacidade')
    if (!Number.isFinite(price) || price < 0) invalid.push('preço')
    if (!Number.isFinite(fee) || fee < 0 || fee > 100) invalid.push('comissão')
    if (logoUrl === false) invalid.push('logo (use link https:// de imagem)')
    if (!startsAt || cutoffAt === false || expiresAt === false) invalid.push('horários de Brasília')
    if (invalid.length) return jsonError(`Revise: ${invalid.join(', ')}.`, 400)
    const created = await inTransaction(async (client) => {
      // Teste sem documento: organização sem CPF/CNPJ, reaproveitada pelo nome.
      const noDocument = isTest && !organizationDocument
      const existingOrg = noDocument
        ? await client.query<{ id: string }>('SELECT id FROM organizations WHERE document_number IS NULL AND lower(name)=lower($1) LIMIT 1', [organizationName])
        : await client.query<{ id: string }>('SELECT id FROM organizations WHERE person_type=$1 AND document_number=$2 LIMIT 1', [organizationPersonType, organizationDocument])
      const org = existingOrg.rowCount ? existingOrg : await client.query<{ id: string }>('INSERT INTO organizations(name,person_type,document_number) VALUES ($1,$2,$3) RETURNING id', [organizationName, noDocument ? null : organizationPersonType, noDocument ? null : organizationDocument])
      if (existingOrg.rowCount && !noDocument) await client.query('UPDATE organizations SET name=$2,updated_at=now() WHERE id=$1', [org.rows[0].id, organizationName])
      const event = await client.query<{ id: string }>(`INSERT INTO events
        (organization_id,name,slug,category,logo_url,starts_at,venue_name,capacity,status,timezone,sales_cutoff_at,expires_at,platform_fee_percent,contractor_cnpj,bar_module_enabled,is_test)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'published','America/Sao_Paulo',$9,$10,$11,$12,$13,$14) RETURNING id`,
        [org.rows[0].id,name,slug,typeof body.category === 'string' ? body.category.slice(0,80) : 'event',logoUrl,startsAt,venueName,capacity,cutoffAt,expiresAt,fee,contractorCnpj||null,body.barModuleEnabled===true,isTest])
      await client.query('INSERT INTO ticket_lots(event_id,name,price,capacity) VALUES($1,$2,$3,$4)', [event.rows[0].id,typeof body.lotName==='string'&&body.lotName.trim()?body.lotName.trim():'Lote 1',price,capacity])
      return event.rows[0]
    })
    return Response.json({ event: created }, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar evento:', error instanceof Error ? error.message : 'erro interno')
    if ((error as { code?: string } | null)?.code === '23505') return jsonError('Já existe um evento com este slug. Escolha outro endereço público.', 409)
    return jsonError('Não foi possível criar o evento. Verifique slug duplicado e schema do banco.', 503)
  }
}
