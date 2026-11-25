import Link from 'next/link'
import { PublicEventStore } from '@/components/store/PublicEventStore'

export const dynamic = 'force-static'

export default function DemoPage() {
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-between gap-3 border-b border-amber-300/20 bg-slate-950/95 px-4 py-2 text-[11px] text-amber-200 backdrop-blur">
        <span>Modo demonstração · dados fictícios · nenhum pagamento será iniciado</span>
        <span className="flex items-center gap-4"><Link href="/" className="text-slate-400 hover:text-white">Landing page</Link><Link href="/login" className="text-slate-400 hover:text-white">Abrir login do painel</Link></span>
      </div>
      <div className="pt-8">
        <PublicEventStore event={{
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Festival Aurora 2027',
          slug: 'festival-aurora-2027',
          category: 'Festival',
          logo_url: null,
          starts_at: '2027-03-20T21:00:00.000Z',
          venue_name: 'Arena Aurora',
          venue_address: 'Av. das Experiências, 100 · Florianópolis/SC',
          capacity: 1200,
          event_used: 184,
          status: 'published',
          sales_cutoff_at: '2027-03-20T16:00:00.000Z',
          expires_at: '2027-03-21T06:00:00.000Z',
          timezone: 'America/Sao_Paulo',
          demo: true,
          lots: [
            { id: '00000000-0000-4000-8000-000000000011', name: '1º lote · pista', price: 89.9, capacity: 400, sold: 184, reserved: 12, active: true },
            { id: '00000000-0000-4000-8000-000000000012', name: 'Área premium', price: 159.9, capacity: 200, sold: 66, reserved: 4, active: true },
          ],
        }} />
      </div>
    </>
  )
}
