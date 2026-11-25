import { getSession } from '@/lib/session'
import { inTransaction } from '@/lib/db'
import { jsonError, sameOriginOrError } from '@/lib/authorization'
import { isUuid } from '@/lib/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type RouteContext = { params: Promise<{ eventId: string }> }
type LotInput = { id?: string; name: string; price: number; capacity: number }

export async function PUT(request: Request, { params }: RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  const { eventId } = await params
  if (!isUuid(eventId)) return jsonError('Identificador de evento inválido.', 400)
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin pode editar os lotes.', user ? 403 : 401)

  try {
    const body = await request.json() as { lots?: unknown }
    if (!Array.isArray(body.lots) || body.lots.length < 1 || body.lots.length > 40) {
      return jsonError('Informe de 1 a 40 lotes para salvar.', 400)
    }

    const lots: LotInput[] = []
    for (const value of body.lots) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return jsonError('Há um lote inválido na lista.', 400)
      const row = value as Record<string, unknown>
      const id = typeof row.id === 'string' ? row.id : undefined
      const name = typeof row.name === 'string' ? row.name.trim() : ''
      const price = Number(row.price)
      const capacity = Number(row.capacity)
      const invalidCents = Math.abs(price * 100 - Math.round(price * 100)) > 1e-6
      if ((id !== undefined && !isUuid(id)) || !name || name.length > 120 || !Number.isFinite(price) || price < 0 || price > 9_999_999_999.99 || invalidCents || !Number.isInteger(capacity) || capacity < 1 || capacity > 2_147_483_647) {
        return jsonError('Revise o nome, o preço e a capacidade de cada lote.', 400)
      }
      lots.push({ ...(id ? { id } : {}), name, price, capacity })
    }
    const lotIds = lots.flatMap((lot) => lot.id ? [lot.id] : [])
    if (new Set(lotIds).size !== lotIds.length) return jsonError('Há identificadores de lote repetidos.', 400)
    const normalizedNames = lots.map((lot) => lot.name.toLocaleLowerCase('pt-BR'))
    if (new Set(normalizedNames).size !== normalizedNames.length) return jsonError('Os nomes dos lotes precisam ser diferentes.', 400)

    const saved = await inTransaction(async (client) => {
      const event = await client.query<{ status: string }>(`SELECT status::text AS status FROM events WHERE id=$1 FOR UPDATE`, [eventId])
      if (!event.rowCount) throw new Error('EVENT_NOT_FOUND')
      if (['encerrado', 'finished', 'cancelled'].includes(event.rows[0].status)) throw new Error('EVENT_CLOSED')

      const existing = await client.query<{ id: string; sold: number; reserved: number }>(`SELECT id,sold_count AS sold,reserved_count AS reserved
        FROM ticket_lots WHERE event_id=$1 ORDER BY created_at FOR UPDATE`, [eventId])
      const existingIds = new Set(existing.rows.map((row) => row.id))
      const submittedExistingIds = new Set(lotIds.filter((id) => existingIds.has(id)))
      if (submittedExistingIds.size !== existingIds.size || lotIds.some((id) => !existingIds.has(id))) {
        throw new Error('LOTS_CHANGED')
      }
      const counts = new Map(existing.rows.map((row) => [row.id, Number(row.sold) + Number(row.reserved)]))
      for (const lot of lots) {
        if (lot.id && lot.capacity < (counts.get(lot.id) ?? 0)) throw new Error(`LOT_CAPACITY:${lot.name}`)
        if (lot.id) {
          await client.query(`UPDATE ticket_lots SET name=$3,price=$4,capacity=$5,updated_at=now() WHERE id=$1 AND event_id=$2`,
            [lot.id, eventId, lot.name, lot.price, lot.capacity])
        } else {
          await client.query(`INSERT INTO ticket_lots(event_id,name,price,capacity) VALUES($1,$2,$3,$4)`,
            [eventId, lot.name, lot.price, lot.capacity])
        }
      }
      const result = await client.query(`SELECT id,name,price,capacity,sold_count AS sold,reserved_count AS reserved,active
        FROM ticket_lots WHERE event_id=$1 ORDER BY created_at`, [eventId])
      return result.rows
    })

    return Response.json({ lots: saved })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'EVENT_NOT_FOUND') return jsonError('Evento não encontrado.', 404)
    if (message === 'EVENT_CLOSED') return jsonError('Não é possível alterar lotes de evento encerrado, finalizado ou cancelado.', 409)
    if (message === 'LOTS_CHANGED') return jsonError('A lista de lotes mudou desde que foi aberta. Atualize a tela e tente novamente.', 409)
    if (message.startsWith('LOT_CAPACITY:')) return jsonError(`A capacidade do lote ${message.slice('LOT_CAPACITY:'.length)} não pode ficar abaixo dos ingressos vendidos e reservados.`, 409)
    if (message.includes('ticket_lots_event_id_name_key') || message.includes('duplicate key')) return jsonError('Já existe um lote com esse nome neste evento.', 409)
    console.error('Erro ao salvar lotes:', message || 'erro interno')
    return jsonError('Não foi possível salvar os lotes. Confira a conexão e o schema do banco.', 503)
  }
}
