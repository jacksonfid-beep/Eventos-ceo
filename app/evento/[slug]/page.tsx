import { query } from '@/lib/db'
import { PublicEventStore } from '@/components/store/PublicEventStore'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export default async function PublicEventPage({ params }: Props) {
  const { slug } = await params
  try {
    const event = await query<{
      id: string
      name: string
      slug: string
      category: string
      logo_url: string | null
      brand_primary_color: string
      brand_secondary_color: string
      cover_image_url: string | null
      starts_at: Date
      venue_name: string
      venue_address: string | null
      capacity: number
      event_used: number
      status: string
      sales_cutoff_at: Date | null
      expires_at: Date | null
      timezone: string
      is_test: boolean
      lots: unknown
    }>(`SELECT e.id,e.name,e.slug,e.category,e.logo_url,e.brand_primary_color,e.brand_secondary_color,e.cover_image_url,e.starts_at,e.venue_name,e.venue_address,e.capacity,
        COALESCE((SELECT sum(all_lots.sold_count + all_lots.reserved_count) FROM ticket_lots all_lots WHERE all_lots.event_id=e.id),0)::int AS event_used,
        e.status::text AS status,e.sales_cutoff_at,e.expires_at,e.timezone,e.is_test,
        COALESCE((SELECT json_agg(json_build_object(
          'id',l.id,'name',l.name,'price',l.price,'capacity',l.capacity,
          'sold',l.sold_count,'reserved',l.reserved_count,'active',l.active
        ) ORDER BY l.created_at) FROM ticket_lots l WHERE l.event_id=e.id AND l.active=TRUE),'[]'::json) AS lots
      FROM events e WHERE e.slug=$1 AND e.status::text='published' LIMIT 1`, [slug])
    if (!event.rowCount) return <main className="min-h-screen bg-slate-950 p-8 text-slate-200"><h1 className="text-xl font-semibold">Evento não encontrado</h1><p className="mt-2 text-sm text-slate-500">Este evento não está publicado ou o endereço está incorreto.</p></main>
    const row = event.rows[0]
    const lots = (row.lots as { id: string; name: string; price: number | string; capacity: number; sold: number; reserved: number; active: boolean }[]).map((lot) => ({
      ...lot,
      price: Number(lot.price),
      capacity: Number(lot.capacity),
      sold: Number(lot.sold),
      reserved: Number(lot.reserved),
    }))
    return <PublicEventStore event={{
      ...row,
      capacity: Number(row.capacity),
      event_used: Number(row.event_used),
      starts_at: row.starts_at?.toISOString(),
      sales_cutoff_at: row.sales_cutoff_at?.toISOString() ?? null,
      expires_at: row.expires_at?.toISOString() ?? null,
      lots,
    }} />
  } catch {
    return <main className="min-h-screen bg-slate-950 p-8 text-slate-200"><h1 className="text-xl font-semibold">Vitrine temporariamente indisponível</h1><p className="mt-2 max-w-lg text-sm text-slate-500">A vitrine precisa de uma conexão de banco configurada no servidor. Nenhum pagamento foi iniciado.</p></main>
  }
}
