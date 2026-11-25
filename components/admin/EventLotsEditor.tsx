'use client'

import { useEffect, useState } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'

type LotRecord = {
  id: string
  name: string
  price: number | string
  capacity: number
  sold: number
  reserved: number
  active: boolean
}
type LotDraft = {
  key: string
  id?: string
  name: string
  price: string
  capacity: string
  sold: number
  reserved: number
  active: boolean
}

const input = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-amber-400'
const newKey = () => `novo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const toDrafts = (rows: LotRecord[]): LotDraft[] => rows.map((row) => ({
  key: row.id,
  id: row.id,
  name: row.name,
  price: String(row.price),
  capacity: String(row.capacity),
  sold: Number(row.sold) || 0,
  reserved: Number(row.reserved) || 0,
  active: row.active !== false,
}))

export function EventLotsEditor({ eventId, lots, onSaved }: { eventId: string; lots: LotRecord[]; onSaved: (lots: LotRecord[]) => void }) {
  const [drafts, setDrafts] = useState<LotDraft[]>(() => toDrafts(lots))
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const label = 'mb-1 block text-[10px] font-medium text-slate-500'

  useEffect(() => {
    setDrafts(toDrafts(lots))
  }, [lots])

  function update(key: string, field: 'name' | 'price' | 'capacity', value: string) {
    setDrafts((current) => current.map((lot) => lot.key === key ? { ...lot, [field]: value } : lot))
    setNotice(null)
  }

  function addLot() {
    const ordinal = drafts.length + 1
    setDrafts((current) => [...current, { key: newKey(), name: `Lote ${ordinal}`, price: '0', capacity: '100', sold: 0, reserved: 0, active: true }])
    setNotice(null)
  }

  function removeDraft(key: string) {
    setDrafts((current) => current.filter((lot) => lot.key !== key))
  }

  async function saveLots() {
    setSaving(true)
    setNotice(null)
    try {
      const response = await fetch(`/api/admin/events/${eventId}/lots`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lots: drafts.map(({ id, name, price, capacity }) => ({ id, name, price: Number(price), capacity: Number(capacity) })) }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível salvar os lotes.')
      const savedLots = body.lots as LotRecord[]
      setDrafts(toDrafts(savedLots))
      onSaved(savedLots)
      setNotice({ kind: 'success', text: 'Lotes salvos. Os ingressos vendidos e reservados foram preservados.' })
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Falha ao salvar os lotes.' })
    } finally {
      setSaving(false)
    }
  }

  const invalid = drafts.length < 1 || drafts.some((lot) => {
    const price = Number(lot.price)
    const capacity = Number(lot.capacity)
    return !lot.name.trim() || !Number.isFinite(price) || price < 0 || price > 9_999_999_999.99
      || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6
      || !Number.isInteger(capacity) || capacity < Math.max(1, lot.sold + lot.reserved) || capacity > 2_147_483_647
  })

  return (
    <section className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Lotes e valores</h3>
          <p className="mt-1 max-w-xl text-[10px] leading-5 text-slate-500">Ajuste preço e capacidade ou crie outro lote. Ingressos já vendidos/reservados não podem ser reduzidos nem apagados.</p>
        </div>
        <button type="button" onClick={addLot} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"><Plus size={13} /> Novo lote</button>
      </div>

      <div className="mt-4 space-y-3">
        {drafts.map((lot, index) => (
          <div key={lot.key} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2"><span className="flex size-6 items-center justify-center rounded-lg bg-amber-400/10 text-[10px] font-bold text-amber-300">{String(index + 1).padStart(2, '0')}</span><span className="text-xs font-semibold text-slate-200">{lot.id ? 'Lote cadastrado' : 'Novo lote'}</span>{!lot.active && <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[9px] text-slate-500">Pausado</span>}</div>
              {!lot.id && <button type="button" aria-label={`Remover ${lot.name}`} onClick={() => removeDraft(lot.key)} className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={14} /></button>}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1.3fr_.8fr_.8fr]">
              <label><span className={label}>Nome do lote</span><input maxLength={120} value={lot.name} onChange={(event) => update(lot.key, 'name', event.target.value)} className={input} placeholder="Ex.: Pista · 1º lote" /></label>
              <label><span className={label}>Preço (R$)</span><input type="number" min="0" max="9999999999.99" step="0.01" value={lot.price} onChange={(event) => update(lot.key, 'price', event.target.value)} className={input} /></label>
              <label><span className={label}>Vagas no lote</span><input type="number" min={Math.max(1, lot.sold + lot.reserved)} max="2147483647" step="1" value={lot.capacity} onChange={(event) => update(lot.key, 'capacity', event.target.value)} className={input} /><span className="mt-1 block text-[9px] text-slate-600">{lot.sold} vendido(s) · {lot.reserved} reservado(s)</span></label>
            </div>
          </div>
        ))}
      </div>

      {notice && <p role="status" className={`mt-3 rounded-lg border p-3 text-[10px] ${notice.kind === 'error' ? 'border-rose-500/30 bg-rose-500/5 text-rose-200' : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-200'}`}>{notice.text}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
        <p className="text-[9px] text-slate-600">Lotes existentes não são apagados; alterações preservam a trilha de vendas.</p>
        <button type="button" onClick={() => void saveLots()} disabled={saving || invalid} className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"><Save size={14} />{saving ? 'Salvando…' : 'Salvar lotes'}</button>
      </div>
    </section>
  )
}
