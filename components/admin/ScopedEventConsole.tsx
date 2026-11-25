'use client'

import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, CalendarClock, ClipboardCheck, Download, LogOut, RefreshCw, Store, Ticket, Users, Wallet } from 'lucide-react'
import { BarPOS } from '@/components/admin/BarPOS'
import { GateConsole } from '@/components/admin/GateConsole'
import { formatBrasiliaDateTime } from '@/lib/horario-brasilia'
import type { UserRole } from '@/lib/session'

type EventRow={id:string;name:string;slug:string;status:string;startsAt:string;salesCutoffAt:string|null;expiresAt:string|null;finalReportGeneratedAt:string|null;barModuleEnabled:boolean;venueName:string;capacity:number;timezone:string}
type Summary={event:{id:string;name:string;status:string;startsAt:string;capacity:number;venueName:string;timezone:string;barModuleEnabled:boolean};ticketSold:number;ticketAvailable:number;checkins:number;organizerNetRevenue:number;barRevenue:number|null;lots:{id:string;name:string;capacity:number;sold:number;reserved:number;available:number}[]}
function escapeCell(value:unknown){const text=value===null||value===undefined?'':value instanceof Date?value.toISOString():String(value);return `"${text.replace(/"/g,'""')}"`}
function downloadCsv(filename:string,rows:Record<string,unknown>[]){const keys=rows.length?Object.keys(rows[0]):['resultado'];const csv='\uFEFF'+[keys.map(escapeCell).join(';'),...rows.map((row)=>keys.map((key)=>escapeCell(row[key])).join(';'))].join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=filename;link.click();URL.revokeObjectURL(url)}
function brDate(value:string|null){if(!value)return 'Não configurado';try{return formatBrasiliaDateTime(value)}catch{return 'Horário inválido'}}
const brl=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})

export function ScopedEventConsole({role,username}:{role:UserRole;username:string}){
  const isContractor=role==='CONTRATANTE'
  const [events,setEvents]=useState<EventRow[]>([])
  const [selectedEventId,setSelectedEventId]=useState('')
  const [event,setEvent]=useState<EventRow|null>(null)
  const [summary,setSummary]=useState<Summary|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [tab,setTab]=useState(isContractor?'Resumo':'Portaria')
  const [now,setNow]=useState(Date.now())
  const [finalizing,setFinalizing]=useState(false)
  const [notice,setNotice]=useState('')
  const [teamEmail,setTeamEmail]=useState('')
  const [credential,setCredential]=useState<{username:string;password:string}|null>(null)
  const [creatingUser,setCreatingUser]=useState(false)
  const salesClosed=useMemo(()=>!!event?.salesCutoffAt&&now>new Date(event.salesCutoffAt).getTime(),[event,now])

  async function load(eventIdOverride?:string){
    setLoading(true);setError('')
    try{
      const response=await fetch('/api/admin/events',{cache:'no-store'})
      const body=await response.json()
      if(!response.ok)throw new Error(body.error??'Não foi possível abrir o evento.')
      if(!Array.isArray(body.events)||body.events.length===0)throw new Error('Nenhum evento autorizado está vinculado a este login.')
      const list=body.events as EventRow[]
      setEvents(list)
      const current=list.find((item)=>item.id===(eventIdOverride??selectedEventId))??list[0]
      setSelectedEventId(current.id)
      setEvent(current)
      if(isContractor){
        const summaryResponse=await fetch(`/api/admin/events/${current.id}/summary`,{cache:'no-store'})
        const summaryBody=await summaryResponse.json()
        if(!summaryResponse.ok)throw new Error(summaryBody.error??'Não foi possível carregar o resumo do evento.')
        setSummary(summaryBody as Summary)
      }else setSummary(null)
    }catch(cause){setError(cause instanceof Error?cause.message:'Falha ao carregar evento.')}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load();const clock=setInterval(()=>setNow(Date.now()),5000);const refresh=setInterval(()=>void load(),30000);return()=>{clearInterval(clock);clearInterval(refresh)}},[])

  async function logout(){await fetch('/api/auth/logout',{method:'POST'});window.location.assign('/login')}
  async function generateTeamAccess(){
    if(!event)return
    setCreatingUser(true);setError('');setNotice('')
    try{
      const response=await fetch(`/api/admin/events/${event.id}/users`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role:'PORTARIA_BAR',email:teamEmail||undefined})})
      const body=await response.json();if(!response.ok)throw new Error(body.error??'Não foi possível gerar o acesso.')
      setCredential({username:body.username,password:body.password});setTeamEmail('');setNotice('Acesso temporário gerado e limitado a este evento. A senha é exibida uma única vez.')
    }catch(cause){setError(cause instanceof Error?cause.message:'Falha ao gerar acesso.')}
    finally{setCreatingUser(false)}
  }
  async function finalize(){
    if(!event)return
    if(!window.confirm('Confirma a geração dos relatórios finais Financeiro, Portaria e Bar? O evento será ENCERRADO e todos os acessos CONTRATANTE/PORTARIA_BAR deste evento serão desativados. Esta ação não pode ser desfeita.'))return
    setFinalizing(true);setError('');setNotice('')
    try{
      const response=await fetch(`/api/admin/events/${event.id}/reports/finalize`,{method:'POST'})
      const body=await response.json();if(!response.ok)throw new Error(body.error??'Não foi possível gerar relatórios.')
      const reports=body.reports
      downloadCsv('relatorio-financeiro-final.csv',reports.finance)
      downloadCsv('relatorio-portaria-final.csv',reports.gate)
      downloadCsv('relatorio-bar-final.csv',reports.bar)
      setEvent((current)=>current?{...current,status:'encerrado',finalReportGeneratedAt:body.generatedAt}:current)
      setNotice('Relatórios finais exportados. O evento está ENCERRADO e os acessos do contratante e da equipe foram desativados.')
    }catch(cause){setError(cause instanceof Error?cause.message:'Falha ao exportar relatórios.')}
    finally{setFinalizing(false)}
  }

  const tabs=isContractor?['Resumo','Portaria','Equipe Operacional',...(event?.barModuleEnabled?['Caixa de Fichas']:[])]:['Portaria',...(event?.barModuleEnabled?['Caixa de Fichas']:[])]
  return <main className="min-h-screen bg-slate-950 text-slate-100">
    <header className="border-b border-slate-800 bg-slate-950/95"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4"><div><p className="text-sm font-bold">CEO IA - FUTURE TECH</p><p className="text-[10px] text-slate-500">Sistema de gestão on line de eventos</p><p className="mt-1 text-[10px] text-slate-600">{role} · {username}</p></div><div className="flex gap-2"><button onClick={()=>void load()} className="rounded-lg border border-slate-700 p-2 text-slate-400" aria-label="Atualizar"><RefreshCw size={15}/></button><button onClick={()=>void logout()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"><LogOut size={14}/>Sair</button></div></div></header>
    <div className="mx-auto max-w-6xl px-4 py-6"><div className="mb-5"><p className="text-[10px] uppercase tracking-[.16em] text-amber-400">Área restrita do evento</p><h1 className="mt-1 text-2xl font-semibold">{event?.name??'Carregando evento…'}</h1>{event&&<p className="mt-1 text-xs text-slate-500">{event.venueName}</p>}</div>
      {error&&<p role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}{notice&&<p role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{notice}</p>}
      {loading&&!event?<div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-sm text-slate-500">Carregando dados deste evento…</div>:event&&<>
        {isContractor&&events.length>1&&<div className="mb-4 rounded-xl border border-slate-800 bg-slate-900 p-4"><label className="block text-xs text-slate-400">Evento selecionado<select value={selectedEventId} onChange={(change)=>{setSelectedEventId(change.target.value);void load(change.target.value)}} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-amber-400">{events.map((item)=><option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}</select></label><p className="mt-2 text-[10px] text-slate-600">Um único login permite alternar somente entre eventos autorizados desta organização.</p></div>}
        {isContractor&&<section className="mb-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2 text-xs text-slate-500"><CalendarClock size={14}/>Corte de vendas · Brasília</div><p className="mt-2 text-sm font-semibold">{brDate(event.salesCutoffAt)}</p></div><div className={`rounded-xl border p-4 ${salesClosed?'border-amber-500/30 bg-amber-500/5':'border-emerald-500/20 bg-emerald-500/5'}`}><p className="text-xs text-slate-500">Vitrine online</p><p className={`mt-2 text-sm font-semibold ${salesClosed?'text-amber-300':'text-emerald-300'}`}>{salesClosed?'VENDAS ENCERRADAS':'Evento ativo'}</p><p className="mt-1 text-[10px] text-slate-500">O corte encerra vendas online, mas não fecha portaria e bar.</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="text-xs text-slate-500">Expiração configurada</p><p className="mt-2 text-sm font-semibold">{brDate(event.expiresAt)}</p></div></section>}
        <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-800" aria-label="Ferramentas do evento">{tabs.map((item)=><button key={item} onClick={()=>setTab(item)} className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs ${tab===item?'border-amber-400 text-amber-300':'border-transparent text-slate-500'}`}>{item==='Resumo'?<Ticket size={14}/>:item==='Portaria'?<ClipboardCheck size={14}/>:item==='Equipe Operacional'?<Users size={14}/>:<Store size={14}/>} {item}</button>)}</nav>
        {isContractor&&tab==='Resumo'&&<div className="space-y-4">
          {!summary?<div className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-500">Carregando indicadores do evento…</div>:<>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="flex items-center gap-2 text-xs text-slate-500"><Ticket size={14}/>Ingressos vendidos</p><p className="mt-2 font-mono text-2xl font-semibold">{summary.ticketSold.toLocaleString('pt-BR')}</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="flex items-center gap-2 text-xs text-slate-500"><Ticket size={14}/>Ingressos disponíveis</p><p className="mt-2 font-mono text-2xl font-semibold">{summary.ticketAvailable.toLocaleString('pt-BR')}</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="flex items-center gap-2 text-xs text-slate-500"><BadgeCheck size={14}/>Check-ins realizados</p><p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">{summary.checkins.toLocaleString('pt-BR')}</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="flex items-center gap-2 text-xs text-slate-500"><Wallet size={14}/>Repasse líquido do organizador</p><p className="mt-2 font-mono text-xl font-semibold text-emerald-300">{brl(summary.organizerNetRevenue)}</p></div></section>
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-sm font-semibold">Ingressos por lote</h2><div className="mt-3 divide-y divide-slate-800">{summary.lots.length?summary.lots.map((lot)=><div key={lot.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"><span className="font-medium">{lot.name}</span><span className="text-slate-400">Vendidos: <b className="text-slate-200">{lot.sold.toLocaleString('pt-BR')}</b> · Disponíveis: <b className="text-slate-200">{lot.available.toLocaleString('pt-BR')}</b> · Capacidade: {lot.capacity.toLocaleString('pt-BR')}</span></div>):<p className="py-3 text-xs text-slate-500">Nenhum lote cadastrado.</p>}</div></section>
            {summary.event.barModuleEnabled&&<section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="flex items-center gap-2 text-sm font-semibold"><Store size={15} className="text-amber-300"/>Faturamento do bar</h2><p className="mt-2 font-mono text-2xl font-semibold">{brl(summary.barRevenue??0)}</p><p className="mt-1 text-[10px] text-slate-500">Vendas pagas registradas no caixa deste evento.</p></section>}
          </>}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-sm font-semibold">Escopo e operação</h2><p className="mt-2 text-xs leading-5 text-slate-500">Este acesso consulta somente o evento vinculado. Use Portaria para busca e liberação nominal, ou Equipe Operacional para criar credenciais de colaboradores deste evento.</p><p className="mt-2 text-[10px] text-slate-600">Fuso: {event.timezone} · status: {event.status}</p></section>
          <section className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-5"><h2 className="text-sm font-semibold text-rose-200">Relatórios finais & encerramento</h2><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-400">Gera e baixa os relatórios Financeiro, Portaria e Bar. Ao confirmar, encerra este evento e desativa os acessos CONTRATANTE e PORTARIA_BAR. Esta ação não pode ser desfeita.</p><button disabled={finalizing||event.status==='encerrado'} onClick={()=>void finalize()} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-400 px-4 py-3 text-xs font-semibold text-slate-950 disabled:opacity-50"><Download size={15}/>{finalizing?'Gerando e exportando…':'Gerar & Exportar Relatórios Finais'}</button>{event.finalReportGeneratedAt&&<p className="mt-2 text-[10px] text-slate-600">Gerado em {brDate(event.finalReportGeneratedAt)}</p>}</section>
        </div>}
        {tab==='Portaria'&&<GateConsole eventId={event.id} allowTransfer={isContractor}/>}
        {tab==='Equipe Operacional'&&isContractor&&<section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="flex items-center gap-2 text-sm font-semibold"><Users size={16} className="text-amber-300"/>Gerar acesso temporário PORTARIA_BAR</h2><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-500">Cria um login limitado à portaria e, se habilitado, ao caixa deste evento. O acesso é desativado quando o evento for encerrado ou expirar.</p><div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]"><input type="email" value={teamEmail} onChange={(event)=>setTeamEmail(event.target.value)} placeholder="E-mail opcional do colaborador" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-100 outline-none focus:border-amber-400"/><button disabled={creatingUser||event.status==='encerrado'} onClick={()=>void generateTeamAccess()} className="rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-50">{creatingUser?'Gerando…':'Gerar credencial PORTARIA_BAR'}</button></div>{credential&&<div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 font-mono text-xs"><p className="mb-2 font-sans font-semibold text-amber-300">Credencial exibida uma única vez</p><p>Usuário: <b className="select-all text-white">{credential.username}</b></p><p className="mt-1">Senha: <b className="select-all text-white">{credential.password}</b></p><button onClick={()=>setCredential(null)} className="mt-3 font-sans text-[10px] text-slate-500 underline">Ocultar credencial</button></div>}</section>}
        {tab==='Caixa de Fichas'&&event.barModuleEnabled&&<BarPOS eventId={event.id} role={role}/>}
      </>}
    </div>
  </main>
}
