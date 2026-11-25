'use client'

import { FormEvent, useState } from 'react'

export function PasswordChangeGate({ username }: { username: string }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!currentPassword) {
      setError('Informe a senha temporária que você recebeu.')
      return
    }
    if (password.length < 12 || password !== confirmation) {
      setError('Use ao menos 12 caracteres e repita exatamente a mesma senha.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ currentPassword, password }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível trocar a senha.')
      window.location.assign('/admin')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível trocar a senha.')
    } finally {
      setSaving(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100"><form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"><p className="text-xs uppercase tracking-[.16em] text-amber-400">Primeiro acesso</p><h1 className="mt-2 text-xl font-semibold">Crie sua senha pessoal</h1><p className="mt-2 text-sm leading-6 text-slate-400">O acesso <b className="text-slate-200">{username}</b> recebeu uma senha temporária. Antes de acessar o painel, defina uma senha que somente você conheça.</p>{error&&<p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}<label className="mt-5 block text-xs text-slate-400">Senha temporária (a que você recebeu)<input autoFocus type="password" autoComplete="current-password" value={currentPassword} onChange={(e)=>setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-100 outline-none focus:border-amber-400" /></label><label className="mt-3 block text-xs text-slate-400">Nova senha<input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(e)=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-100 outline-none focus:border-amber-400" /></label><label className="mt-3 block text-xs text-slate-400">Repetir nova senha<input type="password" minLength={12} value={confirmation} onChange={(e)=>setConfirmation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-100 outline-none focus:border-amber-400" /></label><button disabled={saving} className="mt-5 w-full rounded-lg bg-amber-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-50">{saving?'Salvando…':'Salvar senha e entrar'}</button></form></main>
}
