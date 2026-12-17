'use client'

import { FormEvent, type CSSProperties, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { generateTestCpf, isValidCpf, normalizeCpf } from '@/lib/validation'
import { formatBrasiliaDateTime } from '@/lib/horario-brasilia'

type Lot = { id: string; name: string; price: number; capacity: number; sold: number; reserved: number; active: boolean }
type Event = {
  id: string
  name: string
  slug: string
  category: string
  logo_url: string | null
  brand_primary_color?: string
  brand_secondary_color?: string
  cover_image_url?: string | null
  starts_at: string
  venue_name: string
  venue_address: string | null
  capacity: number
  event_used: number
  status: string
  sales_cutoff_at: string | null
  expires_at: string | null
  timezone: string
  lots: Lot[]
  demo?: boolean
  is_test?: boolean
}
type Buyer = { name: string; cpf: string; phone: string; email: string }

const blank = (): Buyer => ({ name: '', cpf: '', phone: '', email: '' })
const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs outline-none focus:border-amber-400'
const money = (amount: number) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function PublicEventStore({ event }: { event: Event }) {
  const [lotId, setLotId] = useState(event.lots[0]?.id ?? '')
  const [quantity, setQuantity] = useState(1)
  const [buyers, setBuyers] = useState<Buyer[]>([blank()])
  const [consent, setConsent] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'credit_card'>('pix')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [clock, setClock] = useState(Date.now())

  const lot = event.lots.find((item) => item.id === lotId) ?? event.lots[0]
  const eventAvailable = Math.max(0, event.capacity - event.event_used)
  const lotAvailable = lot ? Math.max(0, lot.capacity - lot.sold - lot.reserved) : 0
  const stock = Math.min(lotAvailable, eventAvailable)
  const expired = !!event.expires_at && clock >= new Date(event.expires_at).getTime()
  const salesClosed = !!event.sales_cutoff_at && clock > new Date(event.sales_cutoff_at).getTime()
  const stopped = event.status !== 'published' || salesClosed || expired
  const duplicates = useMemo(() => {
    const values = buyers.map((buyer) => normalizeCpf(buyer.cpf)).filter(Boolean)
    return new Set(values).size !== values.length
  }, [buyers])
  const canBuy = !!lot && quantity >= 1 && quantity <= Math.min(8, stock)
    && buyers.length === quantity && buyers.every((buyer) => buyer.name.trim() && isValidCpf(buyer.cpf))
    && !duplicates && consent && !stopped

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  function setCount(value: number) {
    const count = Math.max(1, Math.min(8, stock, value))
    setQuantity(count)
    setBuyers((current) => Array.from({ length: count }, (_, index) => current[index] ?? blank()))
  }

  function changeBuyer(index: number, key: keyof Buyer, value: string) {
    setBuyers((current) => current.map((buyer, i) => i === index
      ? { ...buyer, [key]: key === 'cpf' ? value.replace(/[^\d.-]/g, '') : value }
      : buyer))
    setError('')
  }

  function fillTestBuyer(index: number) {
    setBuyers((current) => current.map((buyer, i) => i === index
      ? { ...buyer, name: buyer.name.trim() || `Comprador Teste ${index + 1}`, cpf: generateTestCpf() }
      : buyer))
    setError('')
  }

  async function submit(eventSubmit: FormEvent) {
    eventSubmit.preventDefault()
    setError('')
    if (!canBuy || !lot) return
    if (event.demo) {
      setError('Modo demonstração: o checkout está desativado e nenhum pagamento será iniciado.')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/checkout/mercadopago', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, lotId: lot.id, quantity, buyers, consent, paymentMethod }),
      })
      const body = await response.json()
      if (!response.ok) {
        if (body.code === 'VENDAS_ENCERRADAS') setError('VENDAS ENCERRADAS · As vendas online foram encerradas para este evento.')
        else throw new Error(body.error ?? 'Checkout indisponível.')
      } else {
        window.location.assign(body.checkoutUrl)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao iniciar o checkout.')
    } finally {
      setLoading(false)
    }
  }

  const saleLabel = event.sales_cutoff_at ? formatBrasiliaDateTime(event.sales_cutoff_at) : 'Sem corte configurado'
  const total = (Number(lot?.price) || 0) * quantity
  const primary = event.brand_primary_color || '#fbbf24'
  const secondary = event.brand_secondary_color || '#f97316'

  return (
    <main className="min-h-screen bg-[#07111f] text-slate-100" style={{ "--event-primary": primary, "--event-secondary": secondary } as CSSProperties}>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-14">
        {event.is_test && <p role="status" className="mb-6 rounded-xl border border-sky-400/30 bg-sky-400/10 p-3 text-xs leading-5 text-sky-100"><b>EVENTO DE TESTE</b> · A compra é simulada: o pagamento é aprovado na hora, nenhum valor é cobrado e o Mercado Pago não é usado. Use o botão &quot;Gerar CPF de teste&quot; em cada ingresso.</p>}
        <header className="mb-8 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3 shadow-2xl backdrop-blur sm:px-5">
          <a href="/" className="flex items-center gap-3 leading-tight"><img src="/eshow-logo.png" alt="É Show" className="h-10 w-auto object-contain" /><span><b className="block text-xs font-extrabold tracking-[.16em] text-white">É SHOW</b><small className="mt-0.5 block text-[9px] uppercase tracking-wider text-slate-400">Soluções em eventos</small></span></a>
          <span className="rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-wider" style={{ borderColor: `${primary}66`, color: primary, backgroundColor: `${primary}12` }}>Ingressos</span>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1fr_.85fr]">
          <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-6 sm:p-9">{event.cover_image_url && <div className="pointer-events-none absolute inset-x-0 top-0 h-36 opacity-30"><img src={event.cover_image_url} alt="" className="h-full w-full object-cover" /></div>}<div className="relative">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-slate-950 p-1.5 shadow-lg" style={{ borderColor: primary }}>
                {event.logo_url ? <Image src={event.logo_url} alt={`Logo do evento ${event.name}`} width={56} height={56} unoptimized className="h-full w-full object-contain" /> : <span aria-hidden="true" className="flex size-full items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 font-serif text-2xl font-black text-slate-950">{event.name.trim().charAt(0).toUpperCase()}</span>}
              </div>
              <div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-slate-500">Apresentado por</p><p className="mt-1 max-w-[230px] truncate text-sm font-semibold text-slate-200">{event.name}</p></div>
            </div>
            <span className="rounded-md border px-2 py-1 text-[10px] uppercase tracking-wider" style={{ borderColor: `${primary}66`, color: primary, backgroundColor: `${primary}12` }}>{event.category}</span>
            <h1 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl" style={{ color: primary }}>{event.name}</h1>
            <p className="mt-4 text-sm text-slate-400">{new Date(event.starts_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long', timeStyle: 'short' })} · horário de Brasília</p>
            <p className="mt-2 text-sm text-slate-400">{event.venue_name}{event.venue_address ? ` · ${event.venue_address}` : ''}</p>
            <div className="mt-8 border-t border-slate-800 pt-4">
              <p className="text-xs text-slate-500">Corte de vendas online · Brasília</p>
              <p className="mt-1 text-sm font-medium">{saleLabel}</p>
              <p className="mt-3 text-[11px] leading-5 text-slate-600">Após o corte, novas compras online são bloqueadas. O evento e seus serviços de Portaria e Bar seguem ativos.</p>
            </div>
            {stopped && <p role="status" className="mt-6 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">{expired ? 'Este evento expirou.' : 'VENDAS ENCERRADAS · Não é mais possível comprar ingressos online.'}</p>}
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[.06] p-5 shadow-2xl backdrop-blur sm:p-7">
            <h2 className="text-lg font-semibold">Escolha seus ingressos</h2>
            <p className="mt-1 text-xs text-slate-500">Cada ingresso será nominal e precisa de um CPF válido diferente.</p>
            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block text-xs text-slate-400">Lote
                <select value={lot?.id ?? ''} onChange={(e) => { setLotId(e.target.value); setCount(1) }} className={`${input} mt-1`} disabled={stopped}>
                  {event.lots.map((item) => <option key={item.id} value={item.id}>{item.name} · {money(Number(item.price))}</option>)}
                </select>
              </label>

              {lot && <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div>
                  <p className="font-mono text-sm font-semibold">{money(Number(lot.price))} <span className="text-xs font-normal text-slate-500">/ ingresso</span></p>
                  <p className="mt-1 text-[10px] text-slate-600">{stock} disponíveis</p>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="Diminuir quantidade" onClick={() => setCount(quantity - 1)} disabled={quantity <= 1 || stopped} className="size-8 rounded-md border border-slate-700 disabled:opacity-40">−</button>
                  <span className="font-mono text-sm">{quantity}</span>
                  <button type="button" aria-label="Aumentar quantidade" onClick={() => setCount(quantity + 1)} disabled={quantity >= Math.min(8, stock) || stopped} className="size-8 rounded-md border border-slate-700 disabled:opacity-40">+</button>
                </div>
              </div>}

              <div className="max-h-[36vh] space-y-3 overflow-y-auto pr-1">
                {buyers.map((buyer, index) => <fieldset key={index} className="rounded-lg border border-slate-800 p-3">
                  <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Ingresso {index + 1}</legend>
                  {event.is_test && <button type="button" onClick={() => fillTestBuyer(index)} className="mb-2 rounded-md border border-sky-400/40 bg-sky-400/10 px-2.5 py-1.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-400/20">Gerar CPF de teste</button>}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input required maxLength={180} placeholder="Nome completo" autoComplete="name" value={buyer.name} onChange={(e) => changeBuyer(index, 'name', e.target.value)} className={input} />
                    <input required inputMode="numeric" autoComplete="off" placeholder="CPF" value={buyer.cpf} onChange={(e) => changeBuyer(index, 'cpf', e.target.value)} className={input} />
                    <input type="tel" maxLength={40} autoComplete="tel" placeholder="WhatsApp (opcional)" value={buyer.phone} onChange={(e) => changeBuyer(index, 'phone', e.target.value)} className={input} />
                    <input type="email" maxLength={254} autoComplete="email" placeholder="E-mail (opcional)" value={buyer.email} onChange={(e) => changeBuyer(index, 'email', e.target.value)} className={input} />
                  </div>
                </fieldset>)}
              </div>

              <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3 text-[10px] leading-5 text-slate-500">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-amber-400" />
                Autorizo o uso dos dados informados para emissão e validação destes ingressos. Isso não autoriza publicidade.
              </label>

              <div role="group" aria-label="Forma de pagamento desejada" className="grid grid-cols-2 gap-2">
                {([['pix', 'Pix'], ['credit_card', 'Cartão de crédito']] as const).map(([method, label]) => <button
                  type="button" key={method} aria-pressed={paymentMethod === method}
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${paymentMethod === method ? 'text-white' : 'border-slate-800 text-slate-400'}`} style={paymentMethod === method ? { borderColor: primary, backgroundColor: `${primary}1a` } : undefined}
                >{label}</button>)}
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 pt-4 text-sm"><span className="text-slate-400">Total</span><b className="font-mono">{money(total)}</b></div>
              {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
              <button disabled={!canBuy || loading} className="w-full rounded-lg py-3.5 text-xs font-black uppercase tracking-[.12em] text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40" style={{ backgroundColor: primary }}>
                {loading ? 'Preparando checkout…' : stopped ? 'Vendas encerradas' : `Continuar para pagamento · ${money(total)}`}
              </button>
              <p className="text-center text-[9px] leading-4 text-slate-600">Pagamento processado pelo Mercado Pago quando o checkout estiver habilitado. A opção desejada é aplicada à preferência; o saldo em conta pode permanecer disponível conforme as regras do Mercado Pago.</p>
            </form>
          </section>
        </div>
        <footer className="mt-8 text-center text-[10px] text-slate-700">Horários de venda e operação no fuso America/Sao_Paulo.</footer>
      </div>
    </main>
  )
}
