'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Fingerprint, Printer, TicketCheck, X } from 'lucide-react'
import type { DemoTicket, EventData, Participant } from '@/types/eventos'
import { formatCpf } from '@/lib/store'

type IssuedVoucher = {
  ticket: DemoTicket
  participant: Participant
}

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function IngressoNominalModal({
  event,
  vouchers,
  onClose,
  previewOnly = false,
}: {
  event: EventData
  vouchers: IssuedVoucher[]
  onClose: () => void
  previewOnly?: boolean
}) {
  const [activeIndex, setActiveIndex] = useState(0)
  const { ticket, participant } = vouchers[activeIndex]
  const lot = event.lots.find((item) => item.id === ticket.lotId) ?? event.lots[0]

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={previewOnly ? 'Prévia visual de ingresso nominal' : 'Ingresso nominal emitido'}
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-md"
      onMouseDown={(eventClick) => {
        if (eventClick.target === eventClick.currentTarget) onClose()
      }}
    >
      <div className="relative my-auto max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-[26px] border border-slate-700/80 bg-slate-900 shadow-[0_30px_100px_rgba(0,0,0,.65)]">
        <button
          onClick={onClose}
          aria-label="Fechar ingresso"
          className="print-hide absolute right-4 top-4 z-20 rounded-xl border border-white/10 bg-slate-950/70 p-2.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <X size={16} />
        </button>

        <article className="print-document ticket-voucher p-4 sm:p-7">
          <div className="print-hide mb-5 flex items-center gap-3 pr-12">
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300"><TicketCheck size={19} /></span>
            <div>
              <p className="text-sm font-semibold text-slate-100">{previewOnly ? 'Prévia do ingresso' : 'Ingresso emitido'}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{previewOnly ? 'Amostra fictícia para conferir a identidade visual.' : 'Um passe nominal, com a identidade do seu evento.'}</p>
            </div>
          </div>

          {vouchers.length > 1 && (
            <div role="group" aria-label="Selecionar ingresso para visualizar ou imprimir" className="print-hide mb-4 flex flex-wrap gap-2">
              {vouchers.map((voucher, index) => (
                <button
                  key={voucher.ticket.id}
                  type="button"
                  aria-pressed={activeIndex === index}
                  onClick={() => setActiveIndex(index)}
                  className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${activeIndex === index ? 'border-amber-300/60 bg-amber-300 text-slate-950' : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-white'}`}
                >
                  Ingresso {String(index + 1).padStart(2, '0')}
                </button>
              ))}
            </div>
          )}

          <div className="ticket-card overflow-hidden rounded-[24px] border border-white/10 bg-[#f8f6f0] shadow-2xl">
            <section className="ticket-poster relative overflow-hidden px-5 py-6 sm:px-8 sm:py-8">
              <div className="ticket-glow ticket-glow-one" />
              <div className="ticket-glow ticket-glow-two" />
              <div className="ticket-poster-content relative z-10">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="ticket-logo-frame flex size-[58px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-white p-1.5 shadow-lg sm:size-[68px]">
                      {event.logoUrl ? (
                        <Image src={event.logoUrl} alt={`Logo do evento ${event.name}`} width={64} height={64} unoptimized className="h-full w-full object-contain" />
                      ) : (
                        <span className="flex size-full items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 font-serif text-2xl font-black text-slate-950">{event.name.trim().charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="ticket-kicker">INGRESSO OFICIAL</p>
                      <p className="ticket-brand-name mt-1 truncate">{event.kind}</p>
                    </div>
                  </div>
                  <span className={`ticket-status inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] sm:text-[10px] ${previewOnly ? 'ticket-preview-status border-amber-300/25 bg-amber-300/10' : 'border-emerald-300/25 bg-emerald-300/10'}`}>
                    <span className={`size-1.5 rounded-full ${previewOnly ? 'bg-amber-300' : 'bg-emerald-300'}`} /> {previewOnly ? 'PRÉVIA · NÃO VÁLIDO' : 'APROVADO · DEMO'}
                  </span>
                </div>

                <div className="mt-7 max-w-xl sm:mt-9">
                  <p className="ticket-kicker">SEU PRÓXIMO GRANDE MOMENTO</p>
                  <h2 className="ticket-title mt-2 text-3xl font-extrabold leading-[1.06] tracking-tight sm:text-[42px]">{event.name}</h2>
                </div>

                <div className="mt-6 grid gap-3 sm:mt-7 sm:grid-cols-2">
                  <div className="ticket-meta-card rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
                    <p className="ticket-meta-label">DATA E HORÁRIO</p>
                    <p className="ticket-meta-value mt-1.5">{event.date}</p>
                  </div>
                  <div className="ticket-meta-card rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
                    <p className="ticket-meta-label">LOCAL</p>
                    <p className="ticket-meta-value mt-1.5">{event.place}</p>
                  </div>
                </div>
              </div>
            </section>

            <div className="ticket-perforation relative flex items-center" aria-hidden="true"><span className="ticket-cutout ticket-cutout-left" /><span className="ticket-perforation-line" /><span className="ticket-cutout ticket-cutout-right" /></div>

            <section className="ticket-stub px-5 pb-5 pt-4 sm:px-8 sm:pb-7 sm:pt-5">
              <div className="grid gap-4 sm:grid-cols-[1.2fr_.8fr]">
                <div>
                  <p className="ticket-stub-label">INGRESSO NOMINAL PARA</p>
                  <p className="ticket-holder mt-1.5 text-2xl font-bold leading-tight sm:text-[28px]">{participant.name}</p>
                  <p className="ticket-holder-sub mt-1.5 font-mono text-xs">CPF {formatCpf(participant.cpf)}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-1 sm:justify-items-end sm:text-right">
                  <div><p className="ticket-stub-label">LOTE</p><p className="ticket-stub-value mt-1">{lot?.name ?? event.lot}</p></div>
                  <div><p className="ticket-stub-label">VALOR</p><p className="ticket-stub-value mt-1">{lot ? brl(lot.price) : '—'}</p></div>
                </div>
              </div>

              <div className="ticket-code-row mt-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:mt-6 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-amber-300"><Fingerprint size={22} /></span>
                  <div className="min-w-0">
                    <p className="ticket-stub-label">CÓDIGO ÚNICO DE VALIDAÇÃO</p>
                    <p className="ticket-code mt-1 break-all font-mono text-xs font-bold tracking-wide sm:text-sm">{ticket.code}</p>
                  </div>
                </div>
                <span className="ticket-demo-tag shrink-0 rounded-full bg-amber-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] text-amber-800">{previewOnly ? 'Prévia visual' : 'Ingresso de demonstração'}</span>
              </div>

              <div className="mt-4 flex items-start gap-2.5">
                <TicketCheck size={15} className="mt-0.5 shrink-0 text-amber-600" />
                <p className="ticket-instruction text-[10px] leading-relaxed sm:text-[11px]">{previewOnly ? 'Amostra visual fictícia: este código não libera acesso ao evento.' : 'Demonstração de ingresso nominal. Apresente o código e um documento com foto; a validação real depende da configuração do evento.'}</p>
              </div>
            </section>
          </div>

          <div className="print-hide mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => window.print()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 py-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <Printer size={15} /> Imprimir ou salvar ingresso
            </button>
            <button onClick={onClose} className="rounded-xl border border-slate-700 px-5 py-3 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white">Concluir</button>
          </div>
          {vouchers.length > 1 && <p className="print-hide mt-3 text-center text-[10px] text-slate-500">Ingresso {activeIndex + 1} de {vouchers.length} · cada pessoa recebe seu próprio código.</p>}
        </article>
      </div>
    </div>
  )
}
