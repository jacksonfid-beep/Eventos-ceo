'use client'

import { FormEvent, useEffect, useState } from 'react'
import { BadgeCheck, CheckCircle2, Pencil, Printer, Search, Ticket, UserRoundCheck } from 'lucide-react'

interface TicketRow { id:string;code:string;status:string;issuedAt:string;name:string;cpf:string;lot:string;checkedInAt:string|null;gate:string|null }
type TransferTarget = { id:string;name:string;cpf:string }
const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,(character)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]??character))

export function GateConsole({eventId,allowTransfer=false}:{eventId:string;allowTransfer?:boolean}) {
  const [tickets,setTickets]=useState<TicketRow[]>([])
  const [search,setSearch]=useState('')
  const [code,setCode]=useState('')
  const [feedback,setFeedback]=useState('')
  const [ok,setOk]=useState(false)
  const [loading,setLoading]=useState(false)
  const [counts,setCounts]=useState({issued:0,checked_in:0})
  const [readOnly,setReadOnly]=useState(false)
  const [transferTarget,setTransferTarget]=useState<TransferTarget|null>(null)
  const [newCpf,setNewCpf]=useState('')
  const [newName,setNewName]=useState('')

  async function load(q=search) {
    try {
      const response=await fetch(`/api/admin/events/${eventId}/gate?q=${encodeURIComponent(q)}`,{cache:'no-store'})
      const body=await response.json()
      if(!response.ok)throw new Error(body.error??'Portaria indisponível.')
      setTickets(body.tickets);setCounts(body.counts);setReadOnly(body.readOnly===true)
    } catch(error) { setFeedback(error instanceof Error?error.message:'Falha ao consultar portaria.') }
  }
  useEffect(()=>{void load('');const timer=setInterval(()=>void load(),20000);return()=>clearInterval(timer)},[eventId])

  async function checkIn(ticketCode:string) {
    setLoading(true);setFeedback('');setOk(false)
    try {
      const response=await fetch(`/api/admin/events/${eventId}/gate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:ticketCode})})
      const body=await response.json()
      if(!response.ok)throw new Error(body.error??'Falha no check-in.')
      setFeedback(`Entrada liberada: ${body.name}`);setOk(true);setCode('');await load()
    } catch(error) {setFeedback(error instanceof Error?error.message:'Falha no check-in.')}
    finally {setLoading(false)}
  }
  async function submitCheckIn(event:FormEvent) {event.preventDefault();if(code.trim())await checkIn(code.trim())}

  async function printNominalList() {
    const printWindow=window.open('','_blank')
    if(!printWindow){setFeedback('O navegador bloqueou a janela de impressão. Permita pop-ups e tente novamente.');setOk(false);return}
    try {
      const response=await fetch(`/api/admin/events/${eventId}/gate?report=1`,{cache:'no-store'})
      const body=await response.json()
      if(!response.ok)throw new Error(body.error??'Não foi possível gerar a lista nominal.')
      const rows=(body.tickets as TicketRow[]).map((ticket)=>`<tr><td>${escapeHtml(ticket.name)}</td><td>${escapeHtml(ticket.cpf)}</td><td>${escapeHtml(ticket.lot)}</td><td>${ticket.checkedInAt?'Entrada liberada':'Aguardando'}</td></tr>`).join('')
      printWindow.document.open()
      printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Lista nominal · ${escapeHtml(body.event)}</title><style>body{font:12px Arial,sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0 0 4px}p{color:#555;margin:0 0 18px}table{width:100%;border-collapse:collapse}th,td{padding:7px 8px;border-bottom:1px solid #ccc;text-align:left}th{background:#eee;font-size:10px;text-transform:uppercase}@media print{body{margin:12mm}}</style></head><body><h1>Lista nominal da portaria</h1><p>${escapeHtml(body.event)} · ${body.tickets.length} ingresso(s) · ordem alfabética</p><table><thead><tr><th>Participante</th><th>CPF</th><th>Lote</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></body></html>`)
      printWindow.document.close();printWindow.focus();window.setTimeout(()=>printWindow.print(),250)
    } catch(error) {
      printWindow.close();setFeedback(error instanceof Error?error.message:'Falha ao gerar lista.');setOk(false)
    }
  }

  function downloadOfflinePackage() {
    window.location.assign(`/api/admin/events/${eventId}/gate/offline-package`)
  }

  async function saveTransfer(event:FormEvent) {
    event.preventDefault();if(!transferTarget)return
    setLoading(true);setFeedback('');setOk(false)
    try {
      const response=await fetch(`/api/admin/events/${eventId}/gate`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({ticketId:transferTarget.id,cpf:newCpf,fullName:newName})})
      const body=await response.json();if(!response.ok)throw new Error(body.error??'Não foi possível alterar a titularidade.')
      setFeedback(`Titularidade atualizada para ${body.name}.`);setOk(true);setTransferTarget(null);setNewCpf('');setNewName('');await load()
    } catch(error) {setFeedback(error instanceof Error?error.message:'Falha ao alterar titularidade.')}
    finally {setLoading(false)}
  }

  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2 text-xs text-slate-500"><Ticket size={14}/>Ingressos válidos</div><p className="mt-2 font-mono text-2xl font-semibold">{counts.issued.toLocaleString('pt-BR')}</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2 text-xs text-slate-500"><BadgeCheck size={14}/>Entradas liberadas</div><p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">{counts.checked_in.toLocaleString('pt-BR')}</p></div></div>
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{readOnly?'Histórico da Portaria':'Conferir ingresso online'}</h3>{readOnly&&<p className="mt-1 text-xs text-slate-400">Evento encerrado: consulta histórica somente leitura para Super Admin.</p>}<p className="mt-1 text-xs text-slate-500">Digite ou escaneie o código do ingresso, ou busque pelo nome/CPF na lista nominal.</p></div>{!readOnly&&<button type="button" onClick={downloadOfflinePackage} className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-[10px] font-semibold text-sky-200">Preparar pacote offline</button>}</div><form onSubmit={submitCheckIn} className="mt-3 flex flex-wrap gap-2"><input disabled={readOnly} autoFocus value={code} onChange={(event)=>setCode(event.target.value)} placeholder="Código do ingresso" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 font-mono text-sm outline-none focus:border-emerald-400"/><button disabled={readOnly||loading||!code.trim()} className="rounded-lg bg-emerald-400 px-4 py-3 text-xs font-semibold text-slate-950 disabled:opacity-50">{readOnly?'Evento encerrado':loading?'Validando…':'Conferir & liberar entrada'}</button></form>{feedback&&<p role="status" className={`mt-3 rounded-lg border p-3 text-xs ${ok?'border-emerald-500/30 bg-emerald-500/10 text-emerald-200':'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>{ok&&<CheckCircle2 size={14} className="mr-1 inline"/>}{feedback}</p>}</section>
    <section className="rounded-xl border border-slate-800 bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4"><div><h3 className="text-sm font-semibold">Lista nominal da portaria</h3><p className="mt-1 text-[10px] text-slate-600">Busca por CPF/nome. CPFs parcialmente ocultos; relatório completo em ordem alfabética.</p></div><div className="flex flex-wrap items-center gap-2"><button onClick={()=>void printNominalList()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"><Printer size={14}/>Imprimir lista A–Z</button><label className="relative"><Search size={14} className="absolute left-3 top-2.5 text-slate-500"/><input value={search} onChange={(event)=>{setSearch(event.target.value);void load(event.target.value)}} placeholder="Nome, CPF ou código" className="rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs outline-none focus:border-amber-400"/></label></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-xs"><thead className="text-[10px] uppercase tracking-wider text-slate-600"><tr><th className="px-4 py-3">Participante</th><th className="px-4 py-3">CPF</th><th className="px-4 py-3">Lote</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Ações</th></tr></thead><tbody>{tickets.map((ticket)=><tr key={ticket.id} className="border-t border-slate-800"><td className="px-4 py-3">{ticket.name}</td><td className="px-4 py-3 font-mono text-slate-400">{ticket.cpf}</td><td className="px-4 py-3 text-slate-400">{ticket.lot}</td><td className="px-4 py-3">{ticket.checkedInAt?<span className="text-emerald-300">Entrada liberada</span>:<span className="text-amber-300">Aguardando</span>}</td><td className="px-4 py-3"><div className="flex gap-2">{!ticket.checkedInAt&&<button disabled={readOnly||loading||ticket.status!=='valid'} onClick={()=>void checkIn(ticket.code)} className="inline-flex items-center gap-1 rounded-md bg-emerald-400/10 px-2 py-1.5 text-[10px] text-emerald-300 disabled:opacity-40"><UserRoundCheck size={12}/>Liberar</button>}{allowTransfer&&<button disabled={readOnly||!!ticket.checkedInAt} onClick={()=>{setTransferTarget({id:ticket.id,name:ticket.name,cpf:ticket.cpf});setNewName(ticket.name);setNewCpf('')}} className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1.5 text-[10px] text-slate-300 disabled:opacity-40"><Pencil size={12}/>Titularidade</button>}</div></td></tr>)}</tbody></table>{!tickets.length&&<p className="p-6 text-center text-xs text-slate-500">Nenhum ingresso encontrado.</p>}</div>
    </section>
    {transferTarget&&<div role="dialog" aria-modal="true" aria-label="Alterar titularidade" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"><form onSubmit={saveTransfer} className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5"><h2 className="text-base font-semibold">Alterar titularidade</h2><p className="mt-1 text-xs text-slate-500">Ingresso de {transferTarget.name}. Esta ação só é permitida antes do início do evento e antes do check-in.</p><label className="mt-4 block text-xs text-slate-400">Nome completo do novo titular<input required maxLength={200} value={newName} onChange={(event)=>setNewName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"/></label><label className="mt-3 block text-xs text-slate-400">CPF do novo titular<input required inputMode="numeric" maxLength={14} value={newCpf} onChange={(event)=>setNewCpf(event.target.value)} placeholder="000.000.000-00" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-amber-400"/></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={()=>setTransferTarget(null)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Cancelar</button><button disabled={loading} className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">{loading?'Salvando…':'Salvar titularidade'}</button></div></form></div>}
  </div>
}
