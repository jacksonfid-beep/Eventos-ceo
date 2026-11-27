'use client'

import { useEffect, useState } from 'react'
import { Activity, BadgeCheck, CalendarDays, CircleAlert, RefreshCw, Ticket, Users, Wallet } from 'lucide-react'

type DashboardData = {
  metrics: { eventCount: number; ticketCount: number; participantCount: number; checkinCount: number; grossRevenue: number; platformFees: number; organizerNetRevenue: number }
  events: { id: string; name: string; status: string; startsAt: string; venueName: string; capacity: number; ticketCount: number; availableCount: number; checkinCount: number; grossRevenue: number; organizerNetRevenue: number; lots: { id: string; name: string; capacity: number; sold: number; available: number }[] }[]
  dailySales: { day: string; revenue: number; orders: number }[]
  activity: { kind: string; title: string; detail: string; occurredAt: string; color: string }[]
}

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const number = (value: number) => value.toLocaleString('pt-BR')
const shortDate = (value: string) => { if (!value) return "—"; const d = new Date(value.length === 10 ? value + "T12:00:00-03:00" : value); return isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).format(d) }
const dateTime = (value: string) => { const d = new Date(value); return isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(d) }

export function VisaoGeral() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      const response = await fetch('/api/admin/dashboard', { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível carregar a visão geral.')
      setData(body as DashboardData)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao consultar PostgreSQL.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 30_000); return () => window.clearInterval(timer) }, [])

  if (loading && !data) return <div className="border border-[#d9e4f0] bg-white p-8 text-sm text-[#65758d]">Consultando dados reais do banco…</div>
  if (!data) return <div className="border border-[#e8caca] bg-white p-5 text-sm text-[#a53f3f]">{error || 'Não foi possível carregar os dados.'}<button onClick={() => void load()} className="ml-4 inline-flex items-center gap-2 border border-[#d9e4f0] px-3 py-2 text-xs text-[#1464c4]"><RefreshCw size={13}/> Tentar novamente</button></div>

  const metrics = [
    { label: 'Vendas totais', value: brl(data.metrics.grossRevenue), icon: Wallet, tone: 'bg-[#e9f3ff] text-[#1464c4]' },
    { label: 'Ingressos vendidos', value: number(data.metrics.ticketCount), icon: Ticket, tone: 'bg-[#eeeafa] text-[#6753b2]' },
    { label: 'Eventos', value: number(data.metrics.eventCount), icon: CalendarDays, tone: 'bg-[#e5f5ef] text-[#168461]' },
    { label: 'Participantes', value: number(data.metrics.participantCount), icon: Users, tone: 'bg-[#fff2dc] text-[#b87517]' },
  ]
  const maxRevenue = Math.max(1, ...(data.dailySales.map((day) => day.revenue)))
  const featured = data.events[0]

  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-2 text-xs text-[#65758d]"><CalendarDays size={14} className="text-[#1464c4]"/>Métricas e movimentos consultados diretamente no PostgreSQL.</p><button onClick={() => void load()} className="inline-flex items-center gap-2 border border-[#d9e4f0] bg-white px-3 py-2 text-xs font-semibold text-[#304766] hover:border-[#1464c4]"><RefreshCw size={13}/> Atualizar</button></div>
    {error && <p role="alert" className="mb-5 flex items-center gap-2 border border-[#e8caca] bg-white p-3 text-xs text-[#a53f3f]"><CircleAlert size={14}/>{error}</p>}
    <div className="mb-6 grid gap-px border border-[#d9e4f0] bg-[#d9e4f0] sm:grid-cols-2 xl:grid-cols-4">{metrics.map(({ label, value, icon: Icon, tone }) => <div key={label} className="bg-white p-5"><div className="flex items-start justify-between"><span className={`flex size-11 items-center justify-center ${tone}`}><Icon size={21}/></span><span className="text-xs font-semibold text-[#168461]">Dados reais</span></div><p className="mt-5 text-[26px] font-bold tracking-[-.04em] text-[#102c55]">{value}</p><p className="mt-1 text-sm text-[#65758d]">{label}</p></div>)}</div>
    <div className="mb-6 grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <section className="border border-[#d9e4f0] bg-white p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#1464c4]">Vendas pagas</p><h2 className="mt-2 text-xl font-semibold tracking-[-.03em] text-[#102c55]">Evolução por dia</h2><p className="mt-1 text-xs text-[#65758d]">Receita bruta e pedidos registrados nos últimos 7 dias</p></div><Activity size={19} className="text-[#1464c4]"/></div><div className="mt-7 flex h-44 items-end gap-2 border-b border-l border-[#d9e4f0] px-3">{data.dailySales.map((day) => <div key={day.day} className="group relative flex h-full flex-1 items-end"><div title={`${brl(day.revenue)} · ${number(day.orders)} pedidos`} style={{ height: `${day.revenue ? Math.max(3, day.revenue / maxRevenue * 100) : 0}%` }} className={`w-full ${day.revenue ? 'bg-[#1464c4] group-hover:bg-[#0b4e9e]' : 'bg-[#e8eef5]'}`}/></div>)}</div><div className="mt-3 flex justify-between text-[10px] text-[#8795a8]">{data.dailySales.map((day) => <span key={day.day}>{shortDate(day.day)}</span>)}</div><p className="mt-5 border-t border-[#e7edf4] pt-3 text-[10px] text-[#65758d]">Taxas da plataforma: {brl(data.metrics.platformFees)} · líquido dos organizadores: {brl(data.metrics.organizerNetRevenue)}</p></section>
      <section className="border border-[#d9e4f0] bg-[#102c55] p-6 text-white"><div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#8bbcf0]">Próximo evento</p><h2 className="mt-3 text-2xl font-semibold tracking-[-.04em]">{featured?.name ?? 'Nenhum evento cadastrado'}</h2></div><span className="border border-white/30 px-3 py-2 text-center text-xs font-bold">{featured ? shortDate(featured.startsAt) : '—'}</span></div>{featured ? <><div className="mt-12 border-t border-white/20 pt-4"><p className="text-sm text-white/75">{featured.venueName}</p><div className="mt-5 flex items-end justify-between gap-4"><div><p className="text-[11px] text-white/55">Ingressos vendidos</p><b className="text-3xl font-semibold">{number(featured.ticketCount)}</b></div><div className="text-right"><p className="text-[11px] text-white/55">Check-ins</p><b className="text-xl font-semibold">{number(featured.checkinCount)}</b></div></div></div></> : <p className="mt-12 text-sm text-white/70">Cadastre um evento para acompanhar sua operação.</p>}</section>
    </div>
    <div className="mb-6 grid gap-5 xl:grid-cols-[1fr_.9fr]">
      <section className="border border-[#d9e4f0] bg-white p-5"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-[#102c55]">Atividade recente</h2><span className="text-xs text-[#65758d]">Atualização automática</span></div>{data.activity.length ? <div className="mt-3 divide-y divide-[#e7edf4]">{data.activity.slice(0, 5).map((item, index) => <div key={`${item.kind}-${item.occurredAt}-${index}`} className="flex gap-3 py-3"><div className={`mt-1 flex size-8 shrink-0 items-center justify-center ${item.color === 'amber' ? 'bg-[#fff2dc] text-[#b87517]' : 'bg-[#e5f5ef] text-[#168461]'}`}><BadgeCheck size={14}/></div><div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><p className="truncate text-xs font-semibold text-[#203a62]">{item.title}</p><span className="shrink-0 text-[10px] text-[#8795a8]">{dateTime(item.occurredAt)}</span></div><p className="mt-1 truncate text-[11px] text-[#65758d]">{item.detail}</p></div></div>)}</div> : <p className="py-8 text-center text-xs text-[#65758d]">Ainda não há movimentações registradas.</p>}</section>
      <section className="border border-[#d9e4f0] bg-white p-5"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold text-[#102c55]">Eventos e lotes</h2><p className="mt-1 text-xs text-[#65758d]">Visão rápida da capacidade e ocupação.</p></div><Ticket size={18} className="text-[#1464c4]"/></div>{data.events.length ? <div className="mt-4 divide-y divide-[#e7edf4]">{data.events.slice(0, 3).map((event) => <div key={event.id} className="flex items-center gap-3 py-3"><div className="flex size-9 items-center justify-center bg-[#eaf2fc] text-[#1464c4]"><Ticket size={16}/></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#203a62]">{event.name}</p><p className="text-[10px] text-[#65758d]">{event.venueName} · {number(event.capacity)} lugares</p></div><div className="text-right"><b className="block text-xs text-[#102c55]">{number(event.ticketCount)}</b><span className="text-[10px] text-[#65758d]">vendidos</span></div></div>)}</div> : <p className="py-8 text-center text-xs text-[#65758d]">Nenhum evento cadastrado.</p>}</section>
    </div>
    <section className="overflow-hidden border border-[#d9e4f0] bg-white"><div className="border-b border-[#d9e4f0] p-5"><h2 className="text-lg font-semibold text-[#102c55]">Detalhamento dos eventos</h2><p className="mt-1 text-xs text-[#65758d]">Capacidade, ingressos, entradas e receita apurados no banco.</p></div>{!data.events.length ? <p className="p-8 text-center text-sm text-[#65758d]">Nenhum evento cadastrado no PostgreSQL.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-[#f7faff] text-[10px] uppercase tracking-wider text-[#8795a8]"><tr>{['Evento','Status','Vendidos','Disponíveis','Check-ins','Receita líquida'].map((heading)=><th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody>{data.events.map((event)=><tr key={event.id} className="border-t border-[#e7edf4] align-top"><td className="px-4 py-4"><p className="font-semibold text-[#203a62]">{event.name}</p><p className="mt-1 text-[10px] text-[#65758d]">{event.venueName} · capacidade {number(event.capacity)}</p><div className="mt-2 space-y-1">{event.lots.map((lot)=><p key={lot.id} className="text-[10px] text-[#65758d]">{lot.name}: {number(lot.sold)} vendidos · {number(lot.available)} disponíveis</p>)}</div></td><td className="px-4 py-4 text-[#65758d]">{event.status}</td><td className="px-4 py-4 font-semibold text-[#203a62]">{number(event.ticketCount)}</td><td className="px-4 py-4 text-[#65758d]">{number(event.availableCount)}</td><td className="px-4 py-4 text-[#65758d]">{number(event.checkinCount)}</td><td className="px-4 py-4 font-semibold text-[#168461]">{brl(event.organizerNetRevenue)}</td></tr>)}</tbody></table></div>}</section>
  </>
}
