'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Check, RefreshCw } from 'lucide-react'

type Item = {
  id: string
  event_name: string
  provider: string
  event_type: string
  payment_id: string | null
  payment_status: string | null
  reason: string | null
  received_at: string
}

const reasonLabels: Record<string, string> = {
  approved_after_event_closed: 'Pagamento aprovado depois do encerramento do evento.',
  approved_payment_without_live_reservation: 'Pagamento aprovado sem reserva de estoque ainda válida.',
  partial_or_unverified_refund_requires_review: 'Reembolso parcial ou valor reembolsado não confirmado; verificar alocação por ingresso.',
  refund_ticket_count_mismatch: 'Quantidade de ingressos diferente da quantidade comprada.',
  refund_after_checkin: 'Reembolso recebido depois de ao menos um ingresso ter sido usado.',
  chargeback_ticket_count_mismatch: 'Chargeback com divergência na quantidade de ingressos.',
  chargeback_after_checkin: 'Chargeback recebido depois de ao menos um ingresso ter sido usado.',
  chargeback_access_revoked_financial_review_required: 'Acesso revogado por chargeback; capacidade foi conservada até revisão financeira.',
  approved_payment_for_cancelled_order: 'Pagamento aprovado para pedido já cancelado ou reembolsado.',
}

const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

export function ReconciliationQueue() {
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/reconciliation', { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível carregar as reconciliações.')
      setItems(body.items as Item[])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao consultar a fila.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function markReviewed(item: Item) {
    setBusyId(item.id)
    setNotice('')
    setError('')
    try {
      const response = await fetch('/api/admin/reconciliation', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deliveryId: item.id }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível registrar a revisão.')
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      setNotice('Revisão arquivada com registro de usuário e horário. A ação não altera pagamentos, pedidos, estoque ou ingressos.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao registrar a revisão.')
    } finally {
      setBusyId('')
    }
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
      <div className="flex gap-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-300" />
        <div><h2 className="text-sm font-semibold text-amber-100">Reconciliação financeira</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">Confira o pagamento ou reembolso diretamente no Mercado Pago e verifique o caso antes de arquivar. Marcar como revisado só registra quem concluiu a revisão e quando; não envia pagamentos nem altera pedidos ou ingressos.</p></div>
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Atualizar</button>
    </div>

    {notice && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{notice}</p>}
    {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    {loading ? <p className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-xs text-slate-500">Carregando notificações…</p>
      : items.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-center"><Check size={22} className="mx-auto text-emerald-400"/><p className="mt-2 text-sm font-medium">Nenhuma revisão pendente</p><p className="mt-1 text-xs text-slate-500">Novos casos manuais aparecerão aqui, até o limite dos 100 mais recentes.</p></div>
      : <div className="space-y-3">{items.map((item) => <article key={item.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{item.event_name}</h3><span className="rounded-full border border-amber-500/30 bg-amber-500/5 px-2 py-0.5 text-[10px] text-amber-200">Requer revisão</span></div>
            <p className="mt-2 text-xs leading-5 text-slate-400">{reasonLabels[item.reason ?? ''] ?? 'Notificação de pagamento requer conferência manual.'}</p>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-[10px] text-slate-500 sm:grid-cols-2">
              <div><dt className="inline">Pagamento: </dt><dd className="inline break-all font-mono text-slate-300">{item.payment_id ?? 'Referência indisponível'}</dd></div>
              <div><dt className="inline">Status confirmado: </dt><dd className="inline text-slate-300">{item.payment_status ?? item.event_type}</dd></div>
              <div><dt className="inline">Recebido: </dt><dd className="inline text-slate-300">{dateTime(item.received_at)} · Brasília</dd></div>
              <div><dt className="inline">Provedor: </dt><dd className="inline text-slate-300">{item.provider}</dd></div>
            </dl>
          </div>
          <button type="button" onClick={() => void markReviewed(item)} disabled={!!busyId} className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-50">{busyId === item.id ? 'Salvando…' : 'Marcar revisão concluída'}</button>
        </div>
      </article>)}</div>}
  </section>
}
