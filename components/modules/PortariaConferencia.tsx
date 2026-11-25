'use client'

import { useMemo, useState } from 'react'
import { BadgeCheck, CheckCircle2, Printer, Search, Ticket, Users, X } from 'lucide-react'
import type { DemoState, DemoTicket, Participant } from '@/types/eventos'
import { cpfError, formatCpf, maskCpf, normalizeCpf } from '@/lib/store'
import { MetricCard } from './MetricCard'

export function PortariaConferencia({
  state,
  onCheckIn,
  onUpdateCpf,
}: {
  state: DemoState
  onCheckIn: (ticketId: string) => Promise<{ ok: true } | { ok: false; error: string }>
  onUpdateCpf: (currentCpf: string, newCpf: string) => string | null
}) {
  const [selectedEventId, setSelectedEventId] = useState(state.events[0]?.id ?? 1)
  const [query, setQuery] = useState('')
  const [transferPerson, setTransferPerson] = useState<Participant | null>(null)
  const [transferCpf, setTransferCpf] = useState('')
  const [transferError, setTransferError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [checkingTicketId, setCheckingTicketId] = useState<string | null>(null)
  const [showReport, setShowReport] = useState(false)

  const activeEvent = state.events.find((event) => event.id === selectedEventId) ?? state.events[0]
  const eventTickets = useMemo(() => activeEvent
    ? state.tickets.filter((ticket) => ticket.eventId === activeEvent.id)
    : [], [activeEvent, state.tickets])
  const entries = eventTickets.filter((ticket) => ticket.checkedInAt).length
  const visibleTickets = eventTickets.filter((ticket) => {
    const person = state.people.find((item) => normalizeCpf(item.cpf) === normalizeCpf(ticket.cpf))
    return `${person?.name ?? ''} ${formatCpf(ticket.cpf)}`.toLowerCase().includes(query.toLowerCase())
  })

  function startTransfer(person: Participant) {
    setTransferPerson(person)
    setTransferCpf(formatCpf(person.cpf))
    setTransferError('')
  }

  function saveTransfer() {
    if (!transferPerson) return
    const error = cpfError(transferCpf)
    if (error) {
      setTransferError(error)
      return
    }
    const result = onUpdateCpf(transferPerson.cpf, transferCpf)
    if (result) {
      setTransferError(result)
      return
    }
    setTransferPerson(null)
    setTransferError('')
  }

  async function releaseEntry(ticketId: string, participantName: string) {
    if (checkingTicketId) return
    setCheckingTicketId(ticketId)
    try {
      const result = await onCheckIn(ticketId)
      setFeedback(result.ok ? `${participantName} · entrada liberada.` : result.error)
    } finally {
      setCheckingTicketId(null)
    }
  }

  if (!activeEvent) return <p className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-sm text-slate-500">Nenhum evento disponível.</p>

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <MetricCard label="Ingressos emitidos" value={activeEvent.sold.toLocaleString('pt-BR')} icon={Ticket} />
        <MetricCard label="Entradas liberadas" value={String(entries)} icon={BadgeCheck} />
        <MetricCard label="Aguardando entrada" value={String(Math.max(0, activeEvent.sold - entries))} icon={Users} />
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Selecionar evento" value={activeEvent.id} onChange={(event) => setSelectedEventId(Number(event.target.value))} className="max-w-[300px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200">
              {state.events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select>
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"><Search size={14} className="text-slate-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou CPF…" className="w-44 bg-transparent text-xs outline-none placeholder:text-slate-600 sm:w-56" /></div>
          </div>
          <button onClick={() => setShowReport(true)} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"><Printer size={14} /> Imprimir relatório nominal</button>
        </div>
        {feedback && <p role="status" className="border-b border-slate-800 px-4 py-2 text-xs text-amber-300">{feedback}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left">
            <thead><tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-600"><th className="px-5 py-3 font-medium">Participante</th><th className="px-5 py-3 font-medium">CPF</th><th className="px-5 py-3 font-medium">Lote</th><th className="px-5 py-3 font-medium">Status de entrada</th><th className="px-5 py-3 text-right font-medium">Ações</th></tr></thead>
            <tbody>
              {visibleTickets.map((ticket: DemoTicket) => {
                const person = state.people.find((item) => normalizeCpf(item.cpf) === normalizeCpf(ticket.cpf))
                const lot = activeEvent.lots.find((item) => item.id === ticket.lotId)
                return (
                  <tr key={ticket.id} className="border-b border-slate-800/70 last:border-0">
                    <td className="px-5 py-3.5 text-xs font-medium">{person?.name ?? 'Participante não localizado'}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{maskCpf(ticket.cpf)}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">{lot?.name ?? activeEvent.lot}</td>
                    <td className="px-5 py-3.5">{ticket.checkedInAt
                      ? <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400"><CheckCircle2 size={13} /> Entrada liberada às {ticket.checkedInAt}</span>
                      : <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300"><span className="size-1.5 rounded-full bg-amber-400" /> Aguardando</span>}</td>
                    <td className="px-5 py-3.5"><div className="flex justify-end gap-2"><button disabled={!!ticket.checkedInAt || !!checkingTicketId} onClick={() => void releaseEntry(ticket.id, person?.name ?? 'Participante')} className="rounded-md bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40">{ticket.checkedInAt ? 'Entrada utilizada' : checkingTicketId === ticket.id ? 'Validando…' : 'Conferir & liberar'}</button>{person && <button onClick={() => startTransfer(person)} className="rounded-md border border-slate-700 px-2.5 py-1.5 text-[10px] text-slate-400 hover:bg-slate-800">Alterar titular</button>}</div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!visibleTickets.length && <p className="p-8 text-center text-sm text-slate-500">Nenhum participante encontrado para esta busca.</p>}
        </div>
      </div>

      {transferPerson && <div role="dialog" aria-modal="true" aria-label="Alterar titularidade" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setTransferPerson(null) }}>
        <div className="relative w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
          <button onClick={() => setTransferPerson(null)} aria-label="Fechar" className="absolute right-4 top-4 rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white"><X size={15} /></button>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-400">Suporte administrativo</span><h2 className="mt-2 text-xl font-semibold">Alterar titularidade</h2><p className="mt-1 text-xs text-slate-500">Atualize o titular antes da realização do evento.</p>
          <div className="mt-5 rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-[10px] text-slate-500">Titular atual</p><p className="mt-1 text-sm font-medium">{transferPerson.name}</p><p className="mt-1 font-mono text-xs text-slate-500">{maskCpf(transferPerson.cpf)}</p></div>
          <label className="mt-4 flex flex-col gap-1.5 text-xs text-slate-400">Novo CPF do titular<input value={transferCpf} onChange={(event) => { setTransferCpf(event.target.value); setTransferError('') }} inputMode="numeric" placeholder="000.000.000-00" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-amber-500" /></label>
          {transferError && <p role="alert" className="mt-2 text-xs text-rose-300">{transferError}</p>}
          <button onClick={saveTransfer} disabled={!formatCpf(transferCpf) || !!cpfError(transferCpf)} className="mt-4 w-full rounded-lg bg-amber-400 py-3 text-xs font-semibold text-slate-950 disabled:opacity-40">Confirmar alteração</button>
          <p className="mt-2 text-[10px] text-slate-600">O CPF é validado e a alteração é refletida no cadastro e na portaria.</p>
        </div>
      </div>}

      {showReport && <div role="dialog" aria-modal="true" aria-label="Relatório nominal de portaria" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowReport(false) }}>
        <div className="relative my-auto max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
          <button onClick={() => setShowReport(false)} aria-label="Fechar relatório" className="print-hide absolute right-4 top-4 rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white"><X size={15} /></button>
          <div className="print-document">
            <div className="mb-4 flex items-start justify-between pr-10"><div><span className="text-[10px] font-semibold uppercase tracking-widest text-amber-400">Relatório oficial</span><h2 className="mt-2 text-lg font-semibold">Lista nominal de portaria</h2><p className="mt-1 text-xs text-slate-500">{activeEvent.name} · {activeEvent.date}</p></div><button onClick={() => window.print()} className="print-hide flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs"><Printer size={14} /> Imprimir</button></div>
            <div className="border-y border-slate-700 py-2"><div className="grid grid-cols-[1fr_150px_100px] gap-2 text-[9px] font-semibold uppercase tracking-wider text-slate-500"><span>Nome completo</span><span>CPF</span><span>Visto</span></div></div>
            {eventTickets.map((ticket) => {
              const person = state.people.find((item) => normalizeCpf(item.cpf) === normalizeCpf(ticket.cpf))
              return <div key={ticket.id} className="grid grid-cols-[1fr_150px_100px] gap-2 border-b border-slate-800 py-3 text-[11px]"><span>{person?.name ?? 'Participante não localizado'}</span><span className="font-mono text-slate-400">{maskCpf(ticket.cpf)}</span><span className="border-b border-dashed border-slate-700" /></div>
            })}
            <p className="mt-4 text-[9px] text-slate-600">CEO IA - FUTURE TECH · Relatório gerado em {new Date().toLocaleDateString('pt-BR')}</p>
          </div>
        </div>
      </div>}
    </>
  )
}
