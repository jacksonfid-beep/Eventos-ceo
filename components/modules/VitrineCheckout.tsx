'use client'

import { useEffect, useMemo, useState } from 'react'
import { Activity, CreditCard, LayoutDashboard, ShoppingBag, Zap } from 'lucide-react'
import type { BuyerInput, EventData, PaymentMethod, PurchaseInput, PurchaseResult } from '@/types/eventos'
import { availableLotStock, cpfError, normalizeCpf } from '@/lib/store'
import { IngressoNominalModal } from './IngressoNominalModal'
import { areSalesClosed } from '@/lib/horario-brasilia'

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const emptyBuyer = (): BuyerInput => ({ name: '', cpf: '', phone: '', email: '' })

export function VitrineCheckout({
  events,
  onPurchase,
  showViewLink = false,
  onViewStore,
}: {
  events: EventData[]
  onPurchase: (input: PurchaseInput) => Promise<PurchaseResult>
  showViewLink?: boolean
  onViewStore?: () => void
}) {
  const [checkoutEventId, setCheckoutEventId] = useState<number | null>(null)
  const [selectedLotId, setSelectedLotId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [payment, setPayment] = useState<PaymentMethod>('Pix')
  const [paymentGenerated, setPaymentGenerated] = useState(false)
  const [consent, setConsent] = useState(false)
  const [buyers, setBuyers] = useState<BuyerInput[]>([emptyBuyer()])
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [issued, setIssued] = useState<Extract<PurchaseResult, { ok: true }> | null>(null)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const checkoutEvent = events.find((event) => event.id === checkoutEventId) ?? null
  const isClosed = (event: EventData) => event.status === 'encerrado' || !!event.salesCutoffAt && areSalesClosed(new Date(now).toISOString(), event.salesCutoffAt)
  const selectedLot = checkoutEvent?.lots.find((lot) => lot.id === selectedLotId) ?? checkoutEvent?.lots[0]
  const stock = checkoutEvent && selectedLot ? availableLotStock(checkoutEvent, selectedLot.id) : 0
  const duplicateCpf = useMemo(() => {
    const cpfs = buyers.map((buyer) => normalizeCpf(buyer.cpf)).filter(Boolean)
    return new Set(cpfs).size !== cpfs.length
  }, [buyers])
  const validBuyers = buyers.length === quantity && buyers.every((buyer) => buyer.name.trim() && !cpfError(buyer.cpf))
  const canContinue = !!selectedLot && stock >= quantity && quantity > 0 && validBuyers && !duplicateCpf && consent && (!checkoutEvent || !isClosed(checkoutEvent))

  function startCheckout(event: EventData) {
    const firstLot = event.lots[0]
    setCheckoutEventId(event.id)
    setSelectedLotId(firstLot?.id ?? '')
    setQuantity(1)
    setPayment('Pix')
    setPaymentGenerated(false)
    setConsent(false)
    setBuyers([emptyBuyer()])
    setError('')
  }

  function changeQuantity(value: number) {
    const max = Math.max(1, Math.min(8, stock))
    const next = Math.min(max, Math.max(1, value))
    setQuantity(next)
    setBuyers((current) => Array.from({ length: next }, (_, index) => current[index] ?? emptyBuyer()))
    setPaymentGenerated(false)
    setError('')
  }

  function updateBuyer(index: number, key: keyof BuyerInput, value: string) {
    setBuyers((current) => current.map((buyer, buyerIndex) => buyerIndex === index
      ? { ...buyer, [key]: key === 'cpf' ? value.replace(/[^\d.-]/g, '') : value }
      : buyer))
    setError('')
  }

  function closeCheckout() {
    setCheckoutEventId(null)
    setError('')
  }

  async function proceed() {
    if (!checkoutEvent || !selectedLot || !canContinue || submitting) return
    if (isClosed(checkoutEvent)) {
      setError('VENDAS_ENCERRADAS · As vendas online deste evento foram encerradas.')
      setPaymentGenerated(false)
      return
    }
    if (!paymentGenerated) {
      if (quantity > availableLotStock(checkoutEvent, selectedLot.id)) {
        setError('Estoque insuficiente neste lote. Reduza a quantidade para continuar.')
        return
      }
      setPaymentGenerated(true)
      setError('')
      return
    }
    setSubmitting(true)
    try {
      const result = await onPurchase({
        eventId: checkoutEvent.id,
        lotId: selectedLot.id,
        quantity,
        buyers,
        payment,
        consent,
      })
      if (!result.ok) {
        setError(result.error)
        setPaymentGenerated(false)
        return
      }
      setIssued(result)
      setCheckoutEventId(null)
      setError('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Eventos ativos</h2>
            <p className="mt-1 text-xs text-slate-500">Ingressos online · portaria nominal por CPF</p>
          </div>
          {showViewLink && <button onClick={onViewStore} className="text-xs font-medium text-amber-400 hover:text-amber-300">Ver vitrine →</button>}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {events.map((event, index) => {
            const eventStock = Math.min(Math.max(0, event.capacity - event.sold), event.lots.reduce((total, lot) => total + Math.max(0, lot.capacity - lot.sold), 0))
            const eventSalesClosed = isClosed(event)
            return (
              <article key={event.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                <div className={`relative h-32 bg-gradient-to-br ${event.color} p-5`}>
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_10%,rgba(255,255,255,.08),transparent_45%)]" />
                  <div className="relative flex h-full flex-col justify-between">
                    <span className="w-fit rounded-md border border-white/10 bg-slate-950/45 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-200">{event.kind}</span>
                    <div className="flex items-end justify-between">
                      <div className="max-w-[75%]"><h3 className="text-lg font-semibold leading-tight text-white">{event.name}</h3><p className="mt-1 text-xs text-slate-300">{event.date}</p></div>
                      <div className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-slate-950/30">{index === 0 ? <Activity size={19} className="text-amber-300" /> : <LayoutDashboard size={19} className="text-emerald-300" />}</div>
                    </div>
                  </div>
                </div>
                <div className="p-5">
                  <div className="mb-4 flex items-center gap-2 text-xs text-slate-400"><span className="size-1.5 rounded-full bg-slate-500" />{event.place}</div>
                  <div className="mb-2 flex justify-between text-xs"><span className="text-slate-400">Ocupação</span><span className="font-mono text-slate-300">{event.sold.toLocaleString('pt-BR')} <span className="text-slate-600">/ {event.capacity.toLocaleString('pt-BR')}</span> · {Math.round(event.sold / event.capacity * 100)}%</span></div>
                  <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${index === 0 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, event.sold / event.capacity * 100)}%` }} /></div>
                  <p className="mb-5 text-[10px] text-slate-600">{eventStock.toLocaleString('pt-BR')} ingressos disponíveis em {event.lots.length} lote(s)</p>
                  <div className="flex items-center justify-between border-t border-slate-800 pt-4">
                    <div><p className="text-[10px] uppercase tracking-wider text-slate-600">A partir de</p><p className="mt-0.5 font-mono text-base font-semibold">{brl(event.price)}</p></div>
                    <button onClick={() => startCheckout(event)} disabled={eventStock <= 0 || eventSalesClosed} className="flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"><ShoppingBag size={15} /> {eventSalesClosed ? 'Vendas encerradas' : 'Comprar ingressos'}</button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {checkoutEvent && selectedLot && (
        <div role="dialog" aria-modal="true" aria-label="Checkout de ingressos" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCheckout() }}>
          <div className="relative my-auto max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <button onClick={closeCheckout} aria-label="Fechar" className="absolute right-4 top-4 z-10 rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-400 hover:text-white">×</button>
            <div className="p-5 sm:p-7">
              <div className="mb-5"><span className="text-[10px] font-semibold uppercase tracking-[.16em] text-amber-400">Checkout seguro · 01 de 02</span><h2 className="mt-2 text-xl font-semibold">Finalize seu pedido</h2><p className="mt-1 text-xs text-slate-500">{checkoutEvent.name}</p></div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="min-w-0 flex-1">
                  {checkoutEvent.lots.length > 1 ? <label className="flex flex-col gap-1 text-[10px] text-slate-500">Lote<select value={selectedLot.id} onChange={(event) => { setSelectedLotId(event.target.value); setQuantity(1); setBuyers([emptyBuyer()]); setPaymentGenerated(false); setError('') }} className="max-w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200">{checkoutEvent.lots.map((lot) => <option key={lot.id} value={lot.id}>{lot.name}</option>)}</select></label> : <p className="text-xs font-medium">{selectedLot.name}</p>}
                  <p className="mt-1 font-mono text-xs text-slate-400">{brl(selectedLot.price)} / ingresso · {stock.toLocaleString('pt-BR')} disponíveis</p>
                </div>
                <div className="flex items-center gap-3"><button onClick={() => changeQuantity(quantity - 1)} aria-label="Diminuir quantidade" disabled={quantity <= 1} className="flex size-7 items-center justify-center rounded-md border border-slate-700 text-slate-300 disabled:opacity-40">−</button><span className="w-4 text-center font-mono text-sm">{quantity}</span><button onClick={() => changeQuantity(quantity + 1)} aria-label="Aumentar quantidade" disabled={quantity >= Math.min(8, stock)} className="flex size-7 items-center justify-center rounded-md border border-slate-700 text-slate-300 disabled:opacity-40">+</button></div>
              </div>
              <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold">Dados individuais dos titulares</h3><span className="text-[10px] text-slate-600">CPF válido e exclusivo por ingresso</span></div>
              <div className="max-h-[33vh] overflow-y-auto pr-1">
                {buyers.map((buyer, index) => {
                  const duplicate = !!normalizeCpf(buyer.cpf) && buyers.some((other, otherIndex) => otherIndex !== index && normalizeCpf(other.cpf) === normalizeCpf(buyer.cpf))
                  const cpfMessage = buyer.cpf ? (duplicate ? 'Este CPF já está vinculado a outro ingresso do pedido.' : cpfError(buyer.cpf)) : null
                  return (
                    <div key={index} className="mb-3 rounded-lg border border-slate-800 p-3">
                      <div className="mb-3 flex items-center gap-2"><span className="flex size-5 items-center justify-center rounded-full bg-amber-400/10 font-mono text-[10px] text-amber-300">{String(index + 1).padStart(2, '0')}</span><span className="text-xs font-semibold">Titular do ingresso {quantity > 1 ? index + 1 : ''}</span><span className="ml-auto text-[9px] uppercase tracking-wider text-slate-600">Nominal · intransferível</span></div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="sr-only" htmlFor={`buyer-name-${index}`}>Nome completo do titular {index + 1}</label>
                        <input id={`buyer-name-${index}`} required autoComplete="name" placeholder="Nome completo" value={buyer.name} onChange={(event) => updateBuyer(index, 'name', event.target.value)} className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-500" />
                        <div><label className="sr-only" htmlFor={`buyer-cpf-${index}`}>CPF do titular {index + 1}</label><input id={`buyer-cpf-${index}`} required inputMode="numeric" autoComplete="off" placeholder="CPF (11 dígitos)" value={buyer.cpf} onChange={(event) => updateBuyer(index, 'cpf', event.target.value)} aria-invalid={!!cpfMessage} className={`w-full rounded-md border bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-500 ${cpfMessage ? 'border-rose-500/60' : 'border-slate-700'}`} />{cpfMessage && <p className="mt-1 text-[10px] text-rose-300">{cpfMessage}</p>}</div>
                        <label className="sr-only" htmlFor={`buyer-phone-${index}`}>WhatsApp do titular {index + 1}</label>
                        <input id={`buyer-phone-${index}`} autoComplete="tel" placeholder="WhatsApp" value={buyer.phone} onChange={(event) => updateBuyer(index, 'phone', event.target.value)} className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-500" />
                        <label className="sr-only" htmlFor={`buyer-email-${index}`}>E-mail do titular {index + 1}</label>
                        <input id={`buyer-email-${index}`} autoComplete="email" type="email" placeholder="E-mail" value={buyer.email} onChange={(event) => updateBuyer(index, 'email', event.target.value)} className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-500" />
                      </div>
                    </div>
                  )
                })}
              </div>
              <label className="mt-2 flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 accent-amber-400" /><span className="text-[10px] leading-relaxed text-slate-400">Autorizo o uso dos meus dados para recebimento do ingresso e convites futuros, conforme a <span className="text-slate-200">Política de Privacidade (LGPD)</span>. Aceite obrigatório.</span></label>
              <div className="mt-4"><p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pagamento exclusivamente online</p><div className="grid grid-cols-2 gap-2">{(['Pix', 'Cartão de crédito'] as const).map((method, index) => <button key={method} onClick={() => setPayment(method)} className={`flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs ${payment === method ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'}`}>{index === 0 ? <Zap size={14} /> : <CreditCard size={14} />} {method}</button>)}</div></div>
              <div className="mt-4 flex justify-between border-t border-slate-800 pt-4 text-sm"><span className="text-slate-400">Total do pedido</span><span className="font-mono font-semibold">{brl(quantity * selectedLot.price)}</span></div>
              {paymentGenerated && <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-center"><p className="text-xs font-semibold text-emerald-300">Pagamento {payment} gerado</p><p className="mt-1 text-[10px] text-slate-400">{payment === 'Pix' ? 'QR Code dinâmico pronto para leitura' : 'Cartão aguardando autorização do gateway'}</p>{payment === 'Pix' && <div className="mx-auto mt-3 flex size-20 items-center justify-center border border-dashed border-emerald-500/40 bg-slate-950 font-mono text-[9px] text-emerald-300">PIX · QR</div>}</div>}
              {error && <p role="alert" className="mt-3 rounded-md border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-300">{error}</p>}
              {stock < quantity && <p className="mt-3 text-xs text-rose-300">Não há estoque suficiente para esta quantidade.</p>}
              <button disabled={!canContinue || submitting} onClick={proceed} className="mt-4 w-full rounded-lg bg-amber-400 py-3 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40">{submitting ? 'Validando estoque…' : paymentGenerated ? 'Simular Pagamento Aprovado (Webhook)' : `Gerar pagamento ${payment} · ${brl(quantity * selectedLot.price)}`}</button>
              <p className="mt-2 text-center text-[9px] text-slate-600">Demonstração comercial · aprovação simulada do webhook.</p>
            </div>
          </div>
        </div>
      )}

      {issued && (() => {
        const event = events.find((item) => item.id === issued.tickets[0]?.eventId)
        const vouchers = issued.tickets.map((ticket) => ({
          ticket,
          participant: issued.state.people.find((person) => normalizeCpf(person.cpf) === ticket.cpf) ?? issued.firstParticipant,
        }))
        return event && <IngressoNominalModal event={event} vouchers={vouchers} onClose={() => setIssued(null)} />
      })()}
    </>
  )
}
