'use client'

import { useEffect, useState } from 'react'
import { Search, ShieldCheck, Users, Wallet, X, ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react'
import type { Participant } from '@/types/eventos'
import { MetricCard } from './MetricCard'

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const maskCpf = (value: string) => value.length === 11 ? `${value.slice(0, 3)}.***.***-${value.slice(-2)}` : value

type CrmResponse = { metrics: { participantCount: number; consentCount: number; lifetimeValue: number }; people: Participant[]; page: number; pageSize: number; total: number; pages: number }

export function CrmParticipantes() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [crm, setCrm] = useState<CrmResponse | null>(null)
  const [detailPerson, setDetailPerson] = useState<Participant | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams({ q: query, page: String(page) })
        const response = await fetch(`/api/admin/participants?${params}`, { cache: 'no-store', signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.error ?? 'Não foi possível carregar o CRM.')
        setCrm(body as CrmResponse)
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return
        setError(cause instanceof Error ? cause.message : 'Falha ao consultar PostgreSQL.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, query ? 250 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, page])

  const people = crm?.people ?? []
  const consentCount = crm?.metrics.consentCount ?? 0
  const participantCount = crm?.metrics.participantCount ?? 0
  const consentRate = participantCount ? Math.round(consentCount / participantCount * 100) : 0

  return <>
    {error && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"><CircleAlert size={14}/>{error}</p>}
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      <MetricCard label="Participantes únicos" value={String(participantCount)} icon={Users}/>
      <MetricCard label="Com consentimento LGPD" value={`${consentCount} (${consentRate}%)`} icon={ShieldCheck}/>
      <MetricCard label="LTV da base" value={brl(crm?.metrics.lifetimeValue ?? 0)} icon={Wallet}/>
    </div>
    <div className="rounded-xl border border-slate-800 bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
        <div><h2 className="text-sm font-semibold">Base unificada</h2><p className="mt-1 text-xs text-slate-500">Participantes do PostgreSQL · deduplicação por organização e CPF. {crm ? `${crm.total.toLocaleString('pt-BR')} resultado(s)` : ''}</p></div>
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"><Search size={14} className="text-slate-500"/><input value={query} onChange={(event)=>{setQuery(event.target.value);setPage(1)}} placeholder="Nome, CPF ou e-mail…" className="w-44 bg-transparent text-xs outline-none placeholder:text-slate-600"/></div>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[870px] text-left">
        <thead><tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-600">{['Participante','CPF','Contato','LGPD','Eventos','Check-ins','LTV'].map((heading)=><th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead>
        <tbody>{people.map((person)=><tr key={person.cpf} onClick={()=>setDetailPerson(person)} onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' ')setDetailPerson(person)}} tabIndex={0} className="cursor-pointer border-b border-slate-800/70 last:border-0 hover:bg-slate-800/30 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-amber-400"><td className="px-4 py-3.5 text-xs font-medium">{person.name}</td><td className="px-4 py-3.5 font-mono text-xs text-slate-400">{maskCpf(person.cpf)}</td><td className="px-4 py-3.5 text-[11px] text-slate-400">{person.phone || person.email || '—'}</td><td className="px-4 py-3.5">{person.consent?<span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] text-emerald-300">Aceito</span>:<span className="rounded-full bg-slate-800 px-2 py-1 text-[10px] text-slate-500">Não aceito</span>}</td><td className="px-4 py-3.5 font-mono text-xs">{person.events.length}</td><td className="px-4 py-3.5 font-mono text-xs">{person.checkins}</td><td className="px-4 py-3.5 font-mono text-xs">{brl(person.spent)}</td></tr>)}</tbody>
      </table>
      {loading && <p className="p-5 text-center text-xs text-slate-500">Consultando PostgreSQL…</p>}
      {!loading && !people.length && <p className="p-8 text-center text-sm text-slate-500">Nenhum participante encontrado para esta busca.</p>}
      </div>
      <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3"><p className="text-[10px] text-slate-500">Página {crm?.page ?? page} de {crm?.pages ?? 1}</p><div className="flex gap-2"><button disabled={page<=1||loading} onClick={()=>setPage((value)=>Math.max(1,value-1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-40"><ChevronLeft size={14}/>Anterior</button><button disabled={page>=(crm?.pages??1)||loading} onClick={()=>setPage((value)=>value+1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-40">Próxima<ChevronRight size={14}/></button></div></div>
    </div>

    {detailPerson && <div role="dialog" aria-modal="true" aria-label="Perfil do participante" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(event)=>{if(event.target===event.currentTarget)setDetailPerson(null)}}>
      <div className="relative w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"><button onClick={()=>setDetailPerson(null)} aria-label="Fechar perfil" className="absolute right-4 top-4 rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white"><X size={15}/></button>
        <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-400">Perfil do participante</span><h2 className="mt-2 text-xl font-semibold">{detailPerson.name}</h2><p className="mt-1 font-mono text-xs text-slate-500">{maskCpf(detailPerson.cpf)}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">{[['WhatsApp',detailPerson.phone||'—'],['E-mail',detailPerson.email||'—'],['Eventos comprados',String(detailPerson.events.length)],['Check-ins',String(detailPerson.checkins)],['LTV',brl(detailPerson.spent)],['Consentimento LGPD',detailPerson.consent?'Aceito':'Não aceito']].map(([label,value])=><div key={label} className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-1 text-xs font-medium">{value}</p></div>)}</div>
        <h3 className="mb-2 mt-5 text-xs font-semibold">Histórico de eventos</h3>{detailPerson.events.map((name)=><div key={name} className="flex items-center justify-between border-t border-slate-800 py-3 text-xs"><span>{name}</span><span className="text-slate-500">Ingresso emitido</span></div>)}
      </div>
    </div>}
  </>
}
