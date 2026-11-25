'use client'

import { useState } from 'react'
import { Eye } from 'lucide-react'
import type { DemoTicket, EventData, Participant, TicketLot } from '@/types/eventos'
import { IngressoNominalModal } from '@/components/modules/IngressoNominalModal'

type PreviewEvent = {
  name: string
  category: string
  logoUrl: string | null
  startsAt: string
  venueName: string
  venueAddress: string | null
  capacity: number
  lots: { id: string; name: string; price: number | string; capacity: number; sold: number }[]
}

const sampleCpf = '28400000080'

export function EventTicketPreview({ event, logoUrl }: { event: PreviewEvent; logoUrl?: string | null }) {
  const [open, setOpen] = useState(false)
  const firstLot = event.lots[0]
  const parsedDate = new Date(event.startsAt)
  const dateLabel = Number.isNaN(parsedDate.getTime())
    ? 'Data do evento'
    : parsedDate.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long', timeStyle: 'short' })
  const requestedLogo = logoUrl === undefined ? event.logoUrl : logoUrl?.trim() || null
  const safeLogo = requestedLogo && ((requestedLogo.startsWith('/') && !requestedLogo.startsWith('//')) || /^https:\/\//i.test(requestedLogo)) ? requestedLogo : null
  const lots: TicketLot[] = event.lots.length
    ? event.lots.map((lot) => ({ ...lot, price: Number(lot.price), capacity: Number(lot.capacity), sold: Number(lot.sold) }))
    : [{ id: 'preview-lot', name: 'Lote de exemplo', price: 0, capacity: 1, sold: 0 }]
  const eventData: EventData = {
    id: 0,
    name: event.name,
    kind: event.category,
    logoUrl: safeLogo,
    date: dateLabel,
    place: `${event.venueName}${event.venueAddress ? ` · ${event.venueAddress}` : ''}`,
    capacity: event.capacity,
    sold: 0,
    price: firstLot ? Number(firstLot.price) : 0,
    lot: firstLot?.name ?? 'Lote de exemplo',
    color: 'from-slate-900 to-violet-950',
    status: 'published',
    lots,
  }
  const sampleTicket: DemoTicket = {
    id: 'preview-ticket-only',
    eventId: 0,
    lotId: firstLot?.id ?? 'preview-lot',
    cpf: sampleCpf,
    code: 'PREVIA-VISUAL-NAO-VALIDO',
    issuedAt: new Date().toISOString(),
    checkedInAt: null,
  }
  const sampleParticipant: Participant = {
    name: 'Participante de exemplo',
    cpf: sampleCpf,
    phone: '—',
    email: '—',
    consent: false,
    events: [event.name],
    checkins: 0,
    spent: 0,
  }

  return <>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <div><p className="text-xs font-semibold text-slate-200">Prévia visual do ingresso</p><p className="mt-1 text-[10px] text-slate-500">Usa dados fictícios e o logo informado acima; não libera acesso.</p></div>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/15"><Eye size={14} /> Ver ingresso</button>
    </div>
    {open && <IngressoNominalModal event={eventData} vouchers={[{ ticket: sampleTicket, participant: sampleParticipant }]} onClose={() => setOpen(false)} previewOnly />}
  </>
}
