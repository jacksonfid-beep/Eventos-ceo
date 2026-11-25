'use client'

import { useMemo, useState } from 'react'
import { CreditCard, Download, MessageCircle, Send, Settings2 } from 'lucide-react'
import type { CampaignSettings, EventData, LogEntry, Participant } from '@/types/eventos'

const segments = ['Todos com aceite LGPD', 'Público de Feiras/Congressos', 'Público de Shows']

export function RoboConvitesWebhooks({
  events,
  people,
  logs,
  campaign,
  onCampaignChange,
  onAddLog,
}: {
  events: EventData[]
  people: Participant[]
  logs: LogEntry[]
  campaign: CampaignSettings
  onCampaignChange: (campaign: Partial<CampaignSettings>) => void
  onAddLog: (log: LogEntry) => void
}) {
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const activeEvent = events.find((event) => event.id === campaign.eventId) ?? events[0]
  const eligible = useMemo(() => people.filter((person) => campaign.segment === segments[0]
    ? person.consent
    : campaign.segment === segments[1]
      ? person.consent && person.events.some((name) => name.includes('ExpoNegócios'))
      : person.consent && person.events.some((name) => name.includes('Noite Eletrônica'))), [people, campaign.segment])

  const preview = campaign.message
    .replaceAll('{nome}', people.find((person) => person.consent)?.name || 'Mariana')
    .replaceAll('{evento}', activeEvent?.name ?? 'seu evento')
    .replaceAll('{link}', activeEvent ? `https://ceoia.com/e/${activeEvent.id}` : 'https://ceoia.com')

  function sendCampaign() {
    if (!activeEvent || sending || !eligible.length) return
    setSending(true)
    setSent(false)
    window.setTimeout(() => {
      setSending(false)
      setSent(true)
      onAddLog({
        type: 'campanha.disparada',
        title: 'Campanha enviada',
        detail: `${eligible.length} convites · ${activeEvent.name}`,
        time: 'agora',
        color: 'emerald',
      })
    }, 1100)
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-5 flex items-center gap-3"><div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400"><MessageCircle size={17} /></div><div><h2 className="text-sm font-semibold">Disparador de campanhas</h2><p className="mt-1 text-xs text-slate-500">Convites inteligentes via WhatsApp</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[11px] text-slate-400">Evento para divulgar<select value={activeEvent?.id ?? ''} onChange={(event) => onCampaignChange({ eventId: Number(event.target.value) })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200">{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
          <label className="flex flex-col gap-1.5 text-[11px] text-slate-400">Segmento do CRM<select value={campaign.segment} onChange={(event) => onCampaignChange({ segment: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200">{segments.map((segment) => <option key={segment}>{segment}</option>)}</select></label>
        </div>
        <label className="mt-4 flex flex-col gap-1.5 text-[11px] text-slate-400">Mensagem da campanha<textarea value={campaign.message} onChange={(event) => { setSent(false); onCampaignChange({ message: event.target.value }) }} rows={4} className="resize-y rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs leading-relaxed text-slate-200 outline-none focus:border-amber-500" /><span className="text-[10px] text-slate-600">Variáveis disponíveis: {'{nome}'} · {'{evento}'} · {'{link}'}</span></label>
        {sending && <div className="mt-5"><div className="mb-2 flex justify-between text-[11px] text-slate-400"><span>Enviando convites…</span><span>64%</span></div><div className="h-1.5 rounded-full bg-slate-800"><div className="h-full w-[64%] animate-pulse rounded-full bg-emerald-400" /></div></div>}
        <button onClick={sendCampaign} disabled={sending || !eligible.length} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-3 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"><Send size={15} />{sending ? 'Disparando convites…' : sent ? `Campanha enviada · ${eligible.length} contatos` : 'Disparar convites via robô'}</button>
        <p className="mt-2 text-center text-[10px] text-slate-600">{eligible.length} contatos elegíveis · somente consentimentos válidos</p>
      </section>

      <div className="flex flex-col gap-4">
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><MessageCircle size={15} className="text-emerald-400" /><h2 className="text-xs font-semibold">Prévia no WhatsApp</h2></div><span className="text-[10px] text-slate-600">LIVE PREVIEW</span></div>
          <div className="mx-auto max-w-[290px] overflow-hidden rounded-[25px] border-[5px] border-slate-700 bg-[#0b141a] shadow-xl">
            <div className="flex items-center gap-2 border-b border-white/5 bg-[#202c33] px-3 py-2.5"><div className="flex size-7 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold">CE</div><div><p className="text-[10px] font-semibold">CEO IA - FUTURE TECH</p><p className="text-[9px] text-emerald-300">online</p></div></div>
            <div className="min-h-[150px] bg-[#0b141a] p-3"><div className="max-w-[94%] rounded-lg rounded-tl-none bg-[#202c33] p-2.5 text-[10px] leading-relaxed text-slate-200">{preview}<div className="mt-1 text-right text-[8px] text-slate-500">agora ✓✓</div></div></div>
            <div className="bg-[#202c33] px-3 py-2 text-[9px] text-slate-500">Mensagem de convite</div>
          </div>
        </section>
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-semibold">Feed de automações</h2><span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="size-1.5 animate-pulse rounded-full bg-emerald-400" /> AO VIVO</span></div>
          <div className="flex flex-col gap-3">{logs.slice(0, 3).map((log, index) => <div key={`${log.type}-${index}`} className="flex items-start gap-2.5"><div className="mt-1 size-1.5 rounded-full bg-emerald-400" /><div className="min-w-0 flex-1"><p className="font-mono text-[10px] text-emerald-300">{log.type}</p><p className="mt-0.5 truncate text-[10px] text-slate-400">{log.detail}</p></div><span className="text-[9px] text-slate-600">{log.time}</span></div>)}</div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 xl:col-span-2">
        <div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Extensões & integrações</h2><p className="mt-1 text-xs text-slate-500">Prontas para conexão na implantação</p></div><Settings2 size={16} className="text-slate-500" /></div>
        <div className="grid gap-3 md:grid-cols-3">{[
          { icon: CreditCard, title: 'Gateway Pix / Cartão', desc: 'Liquidação e conciliação de pagamentos', status: 'Aguardando conexão', color: 'amber' },
          { icon: MessageCircle, title: 'API Oficial WhatsApp', desc: 'Templates aprovados e envio escalável', status: 'Aguardando conexão', color: 'emerald' },
          { icon: Download, title: 'Extensão PDV Digital', desc: 'Vendas presenciais e sincronização de estoque', status: 'Disponível para instalar', color: 'blue' },
        ].map((card) => <div key={card.title} className="rounded-lg border border-slate-800 bg-slate-950/60 p-4"><div className="mb-3 flex items-center justify-between"><div className={`flex size-8 items-center justify-center rounded-lg ${card.color === 'amber' ? 'bg-amber-500/10 text-amber-400' : card.color === 'emerald' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-blue-500/10 text-blue-400'}`}><card.icon size={16} /></div><span className="size-1.5 rounded-full bg-slate-600" /></div><p className="text-xs font-semibold">{card.title}</p><p className="mt-1 text-[10px] text-slate-500">{card.desc}</p><div className="mt-3 border-t border-slate-800 pt-3 text-[10px] text-slate-600">{card.status}</div></div>)}</div>
      </section>
    </div>
  )
}
