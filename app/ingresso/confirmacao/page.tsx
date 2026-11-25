'use client'

import { useEffect, useMemo, useState } from 'react'

type Ticket = { code: string; name: string; cpf: string; lot: string; status: string; checkedInAt: string | null }
type OrderState = { status: string; paid: boolean; orderId?: string; event?: { name: string; startsAt: string; venueName: string }; amountTotal?: number; tickets: Ticket[]; error?: string }

export default function ConfirmationPage() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), [])
  const orderId = params.get('pedido') ?? ''
  const token = params.get('token') ?? ''
  const [state, setState] = useState<OrderState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!orderId || !token) { setError('Link de consulta incompleto.'); return }
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async () => {
      try {
        const response = await fetch(`/api/public/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
        const body = await response.json() as OrderState
        if (!response.ok) throw new Error(body.error ?? 'Não foi possível consultar o pedido.')
        if (active) {
          setState(body)
          if (!body.paid && body.status === 'pending') timer = setTimeout(check, 4000)
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar o pedido.')
      }
    }
    void check()
    return () => { active = false; if (timer) clearTimeout(timer) }
  }, [orderId, token])

  if (error) return <main className="ticket-shell"><section className="ticket-message"><h1>Não foi possível abrir o pedido</h1><p>{error}</p></section></main>
  if (!state || (state.status === 'pending' && !state.paid)) return <main className="ticket-shell"><section className="ticket-message"><h1>Estamos confirmando seu pagamento</h1><p>Assim que o Mercado Pago confirmar a transação, seus ingressos nominais aparecerão nesta página. Não feche este link.</p><div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full w-1/3 animate-pulse rounded-full bg-amber-400" /></div></section></main>
  if (!state.paid) return <main className="ticket-shell"><section className="ticket-message"><h1>Pedido {state.status === 'cancelled' ? 'cancelado' : 'ainda não aprovado'}</h1><p>Não há ingressos válidos para este pedido.</p></section></main>

  return <main className="ticket-shell"><section className="ticket-message" style={{ width: 'min(760px, 100%)', textAlign: 'left' }}><p className="ticket-eyebrow">PAGAMENTO CONFIRMADO</p><h1>{state.event?.name}</h1><p>Seus ingressos nominais foram emitidos. Salve esta página ou abra cada ingresso para imprimir e apresentar no celular.</p><div className="mt-6 grid gap-3">{state.tickets.map((ticket) => <a key={ticket.code} href={`/ingresso/${encodeURIComponent(ticket.code)}`} className="flex items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-950/60 p-4 no-underline hover:border-amber-400"><span><strong className="block text-sm text-slate-100">{ticket.name}</strong><small className="mt-1 block font-mono text-[10px] text-slate-500">{ticket.lot} · {ticket.code}</small></span><span className="rounded-lg bg-amber-400 px-3 py-2 text-[10px] font-bold text-slate-950">Abrir ingresso</span></a>)}</div></section></main>
}
