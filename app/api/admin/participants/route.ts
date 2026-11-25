import { getSession } from '@/lib/session'
import { query } from '@/lib/db'
import { jsonError } from '@/lib/authorization'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const rollup = `WITH participant_rollup AS (
  SELECT p.id,p.cpf::text AS cpf,p.full_name AS name,COALESCE(p.phone,'') AS phone,COALESCE(p.email,'') AS email,
    p.marketing_consent AS consent,
    COALESCE(array_remove(array_agg(DISTINCT e.name),NULL),ARRAY[]::text[]) AS events,
    COUNT(DISTINCT e.id)::int AS event_count,
    COUNT(DISTINCT ci.ticket_id)::int AS checkins,
    COALESCE(SUM(o.amount_total / NULLIF(o.quantity,0)) FILTER(WHERE o.status='paid' AND t.status='valid'),0)::numeric AS spent
  FROM participants p
  LEFT JOIN tickets t ON t.participant_id=p.id AND t.cpf=p.cpf
  LEFT JOIN orders o ON o.id=t.order_id
  LEFT JOIN events e ON e.id=t.event_id
  LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
  GROUP BY p.id
)`

export async function GET(request: Request) {
  const user = await getSession()
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin pode consultar o CRM global.', user ? 403 : 401)

  const params = new URL(request.url).searchParams
  const search = (params.get('q') ?? '').trim().slice(0, 120)
  const page = Math.max(1, Math.min(100_000, Number.parseInt(params.get('page') ?? '1', 10) || 1))
  const pageSize = 50
  const offset = (page - 1) * pageSize
  const pattern = `%${search}%`

  try {
    const [metricsResult, peopleResult] = await Promise.all([
      query(`${rollup}
        SELECT COUNT(*)::int AS "participantCount",
          COUNT(*) FILTER(WHERE consent)::int AS "consentCount",
          COALESCE(SUM(spent),0)::numeric AS "lifetimeValue"
        FROM participant_rollup`),
      query(`${rollup}
        SELECT cpf,name,phone,email,consent,events,event_count AS "eventCount",checkins,spent,
          COUNT(*) OVER()::int AS "filteredCount"
        FROM participant_rollup
        WHERE $1='' OR name ILIKE $2 OR email ILIKE $2 OR cpf ILIKE $2
        ORDER BY lower(name),cpf LIMIT $3 OFFSET $4`, [search, pattern, pageSize, offset]),
    ])
    const metrics = metricsResult.rows[0]
    const total = Number(peopleResult.rows[0]?.filteredCount ?? 0)
    return Response.json({
      metrics: {
        participantCount: Number(metrics.participantCount),
        consentCount: Number(metrics.consentCount),
        lifetimeValue: Number(metrics.lifetimeValue),
      },
      people: peopleResult.rows.map((person) => ({
        name: person.name,
        cpf: String(person.cpf).trim(),
        phone: person.phone,
        email: person.email,
        consent: person.consent,
        events: person.events ?? [],
        checkins: Number(person.checkins),
        spent: Number(person.spent),
      })),
      page,
      pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    })
  } catch (error) {
    console.error('Erro ao consultar CRM:', error instanceof Error ? error.message : 'erro interno')
    return jsonError('CRM indisponível. Verifique banco e schema.', 503)
  }
}
