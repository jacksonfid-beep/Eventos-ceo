import Image from 'next/image'
import Link from 'next/link'
import { query } from '@/lib/db'

export const dynamic = 'force-dynamic'

type EventRow = {
  name: string
  slug: string
  category: string
  venue_name: string
  venue_address: string | null
  starts_at: Date
  is_test: boolean
  cover_image_url: string | null
  min_price: number | string | null
}

const categories = ['Shows', 'Eventos típicos', 'Teatros', 'Baladas', 'Festivais', 'Esportivos', 'Infantis']
const states = ['Santa Catarina', 'Rio Grande do Sul', 'Paraná']

function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(value)).replace('.', '')
}

async function getEvents(): Promise<EventRow[]> {
  try {
    const result = await query<EventRow>(`SELECT e.name,e.slug,e.category,e.venue_name,e.venue_address,e.starts_at,e.is_test,e.cover_image_url,
      COALESCE((SELECT MIN(l.price) FROM ticket_lots l WHERE l.event_id=e.id AND l.active=TRUE),0)::numeric AS min_price
      FROM events e WHERE e.status::text='published' ORDER BY e.starts_at ASC LIMIT 50`)
    return result.rows
  } catch {
    if (process.env.NODE_ENV !== 'production') return [{
      name: 'Réveillon Amazon 🎆 | 31.12.2026',
      slug: 'reveillon-amazon-31122026',
      category: 'Réveillon',
      venue_name: 'Amazon Club · Chapecó/SC',
      venue_address: 'Rodovia SC 374, KM 1,8 - Distrito de Marechal Bormann',
      starts_at: new Date('2026-12-31T22:00:00-03:00'),
      is_test: true,
      cover_image_url: '/reveillon-amazon.jpg',
      min_price: 0,
    }]
    return []
  }
}

function EventCard({ event }: { event: EventRow }) {
  return <article className="w-[280px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg sm:w-[300px]">
    <Link href={`/evento/${event.slug}`} className="block">
      <div className="relative flex h-40 items-center justify-center overflow-hidden bg-[#14213d] p-7">
        {(event.cover_image_url || event.slug === 'reveillon-amazon-31122026') ? <Image src={event.cover_image_url || '/reveillon-amazon.jpg'} alt="Arte do Réveillon Amazon" fill unoptimized className="object-cover" /> : <Image src="/eshow-logo.png" alt="É Show" width={160} height={90} unoptimized className="relative max-h-20 w-auto object-contain" />}
        <span className="absolute left-3 top-3 rounded bg-[#f58220] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">{event.is_test ? 'Homologação' : event.category}</span>
      </div>
      <div className="p-4"><h3 className="line-clamp-2 min-h-12 text-base font-extrabold leading-6 text-[#14213d]">{event.name}</h3><p className="mt-2 text-xs font-semibold text-slate-500">{event.venue_name}</p><p className="mt-1 text-xs text-slate-500">{formatDate(event.starts_at)}</p><div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-3"><span className="text-xs font-bold text-[#14213d]">{Number(event.min_price) === 0 ? 'Gratuito' : `A partir de R$ ${Number(event.min_price).toFixed(2).replace('.', ',')}`}</span><span className="text-xs font-bold text-[#f58220]">Comprar</span></div></div>
    </Link>
  </article>
}

export default async function HomePage() {
  const events = await getEvents()
  const featured = events[0]
  const stateCodes: Record<string, string> = { 'Santa Catarina': 'SC', 'Rio Grande do Sul': 'RS', 'Paraná': 'PR' }
  const stateSections = states.map((state) => ({ state, events: events.filter((event) => `${event.venue_name} ${event.venue_address ?? ''}`.toUpperCase().includes(stateCodes[state])) })).filter((section) => section.events.length)
  const fallbackSections = stateSections.length ? stateSections : events.length ? [{ state: 'Próximos eventos', events }] : []

  return <main id="top" className="min-h-screen bg-[#f7f7f8] text-[#14213d]">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto max-w-7xl px-5 py-3 lg:px-8"><div className="flex items-center gap-5"><Link href="/" className="shrink-0 rounded-lg bg-black"><img src="/eshow-landing/logo-animated.gif" alt="É Show — logo animada" className="h-20 w-auto object-contain sm:h-24" /></Link><form action="/" method="get" className="flex min-w-0 flex-1 items-center rounded-full border border-slate-300 bg-slate-50 px-4 py-2"><input name="q" aria-label="Buscar eventos" placeholder="Busque por eventos, artistas ou locais" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" /><button className="text-xs font-bold text-[#f58220]">Buscar</button></form><nav className="flex shrink-0 items-center gap-1 text-sm"><Link href="/" className="hidden rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-slate-100 sm:block">Todos os eventos</Link><Link href="/login?mode=admin" className="rounded-lg border-2 border-black bg-black px-4 py-2 font-black text-white shadow-sm transition hover:bg-slate-800">Entrar</Link></nav></div></div></header>
    <div className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap justify-center gap-3 px-5 py-3 lg:px-8">{categories.map((category) => <a key={category} href={`#${category.toLowerCase()}`} className="shrink-0 rounded-lg border-2 border-[#f58220] bg-[#f58220] px-4 py-2 text-sm font-black text-black shadow-sm transition hover:bg-[#ff9b45] hover:text-black">{category}</a>)}</div></div>
    <section aria-label="Apresentação É Show" className="relative isolate overflow-hidden bg-black py-3">
      <div className="relative mx-auto flex min-h-[440px] max-w-7xl items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black px-6 py-16 shadow-2xl sm:min-h-[500px] lg:min-h-[560px]">
        <video
          className="absolute inset-0 z-0 h-full w-full object-cover opacity-75"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster="/eshow-landing/background-poster.jpg"
          aria-hidden="true"
        >
          <source src="/eshow-landing/background.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 z-10 bg-black/40" />
        <div className="pointer-events-none absolute -left-24 top-1/2 z-10 h-72 w-72 -translate-y-1/2 rounded-full border border-orange-500/20" />
        <div className="pointer-events-none absolute -right-32 top-1/3 z-10 h-96 w-96 rounded-full border border-orange-500/15" />
        <div className="relative z-20 mx-auto max-w-4xl text-center text-white">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.32em] text-orange-400">É Show Tickets</p>
          <h1 className="mx-auto max-w-4xl font-display text-3xl font-extrabold uppercase leading-[0.98] tracking-tight sm:text-5xl lg:text-6xl">
            Todo grande evento começa <span className="text-orange-500">muito antes</span> da abertura dos portões.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-sm leading-relaxed text-white/80 sm:text-base">
            Encontre shows, eventos típicos, teatros, festivais, esportivos, infantis e baladas em um só lugar.
          </p>
        </div>
      </div>
    </section>
    <section id="eventos" className="mx-auto max-w-7xl px-5 py-6 lg:px-8"><form action="/" method="get" className="mb-6 flex items-center rounded-full border border-slate-300 bg-white px-4 py-2 shadow-sm md:hidden"><input name="q" aria-label="Buscar eventos" placeholder="Busque eventos, artistas ou locais" className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-slate-400" /><button className="text-xs font-bold text-[#f58220]">Buscar</button></form><div className="mb-6 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#f58220]">É Show Tickets</p><h1 className="mt-1 text-2xl font-black text-[#14213d] sm:text-3xl">Encontre seu próximo evento</h1></div><span className="hidden text-sm text-slate-500 sm:block">Todos os eventos</span></div>
      {featured && <Link href={`/evento/${featured.slug}`} className="group relative mb-10 block min-h-[260px] overflow-hidden rounded-2xl bg-[#14213d] shadow-lg"><div className="absolute inset-0 bg-gradient-to-r from-[#14213d] via-[#14213d]/90 to-transparent" />{(featured.cover_image_url || featured.slug === 'reveillon-amazon-31122026') && <Image src={featured.cover_image_url || '/reveillon-amazon.jpg'} alt="Arte do Réveillon Amazon" fill unoptimized className="object-cover opacity-35 transition group-hover:scale-105" />}<div className="relative max-w-xl p-7 sm:p-10"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ffad67]">Evento em destaque</p><h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">{featured.name}</h2><p className="mt-4 text-sm text-slate-300">{featured.venue_name} · {formatDate(featured.starts_at)}</p><span className="mt-6 inline-flex rounded-lg bg-[#f58220] px-5 py-3 text-xs font-extrabold text-white">Ver detalhes</span></div></Link>}
      <div className="mb-8 flex gap-2 overflow-x-auto border-b border-slate-200 pb-3">{states.map((state, index) => <a key={state} href={`#estado-${index}`} className="shrink-0 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition hover:border-[#f58220] hover:text-[#f58220]">{state}</a>)}</div>
      {fallbackSections.map((section, index) => <section id={`estado-${index}`} key={section.state} className="mb-10"><div className="mb-4 flex items-end justify-between"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#f58220]">Eventos em destaque</p><h2 className="mt-1 text-2xl font-black">{section.state}</h2></div><Link href="#top" className="text-xs font-bold text-[#f58220]">Ver todos</Link></div><div className="flex gap-4 overflow-x-auto pb-3">{section.events.map((event) => <EventCard key={event.slug} event={event} />)}</div></section>)}
      {!events.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">Nenhum evento publicado no momento.</div>}
    </section>
    <footer className="mt-8 border-t border-[#d9680d] bg-[#ffad67] text-black"><div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 text-sm font-semibold text-black sm:grid-cols-2 lg:grid-cols-4 lg:px-8"><div><p className="font-black text-black">Busca</p><div className="mt-4 space-y-2">{categories.map((category) => <a key={category} href="#eventos" className="block hover:text-black hover:underline">{category}</a>)}</div></div><div><p className="font-black text-black">Área do cliente</p><div className="mt-4 space-y-2"><Link href="/login?mode=client" className="inline-flex rounded-lg border-2 border-black bg-black px-4 py-2 font-black text-white shadow-sm transition hover:bg-slate-800">Login do cliente</Link><Link href="/ingresso/confirmacao" className="block hover:text-black hover:underline">Meus ingressos</Link><a href="/termos" className="block hover:text-black hover:underline">Termos de uso</a><a href="/privacidade" className="block hover:text-black hover:underline">Política de privacidade</a></div></div><div><p className="font-black text-black">Suporte</p><div className="mt-4 space-y-2"><a href="https://eshowsolucoes.netlify.app/" className="block hover:text-black hover:underline">Ajuda</a><a href="https://wa.me/5549991298880" className="block hover:text-black hover:underline">Fale conosco</a><a href="https://wa.me/5549991298880" className="mt-2 inline-flex rounded-md bg-black px-3 py-2 text-xs font-black text-[#ffad67]">WhatsApp</a></div></div><div><p className="font-black text-black">É Show Tickets</p><p className="mt-4 leading-6 text-black">Eventos, ingressos e experiências com segurança.</p><a href="https://eshowsolucoes.netlify.app/" className="mt-3 inline-block font-black text-black underline">Conheça a É Show</a></div></div><div className="border-t border-black/80 bg-[#141210] text-white"><div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between lg:px-8"><div className="font-semibold text-white">© 2026 É Show Tickets. Todos os direitos reservados.</div><a href="https://futuretechnologies.com.br" target="_blank" rel="noreferrer" aria-label="Desenvolvido por Future Technologies" className="inline-flex items-center gap-2 rounded-full border border-[#e0b878]/70 bg-[#e0b878]/10 px-3 py-1 transition hover:bg-[#e0b878]/20"><img src="/future-technologies-logo.png" alt="Logo Future Technologies" className="h-6 w-auto rounded-md" /><span className="flex flex-col leading-tight"><span className="text-[8px] uppercase tracking-[0.2em] text-[#d8c2a7]">Desenvolvido por</span><span className="text-xs font-bold text-[#e0b878]">Future Technologies</span></span></a><span className="text-white/70">Chapecó · Santa Catarina</span></div></div></footer>
  </main>
}
