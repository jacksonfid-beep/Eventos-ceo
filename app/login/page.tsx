'use client'

import { FormEvent, useState } from 'react'
import { Activity, ArrowRight, LockKeyhole } from 'lucide-react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function LoginPage() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [mode] = useState<'admin' | 'client'>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'client' ? 'client' : 'admin')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível entrar.')
      router.replace('/admin')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha de conexão.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
    <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
      <div className="mb-8 flex items-center gap-3"><div className="flex size-11 items-center justify-center rounded-xl bg-amber-400 text-slate-950"><Activity size={22}/></div><div><p className="font-bold">CEO IA · Eventos</p><p className="text-xs text-slate-500">{mode === 'client' ? 'Acesso do cliente' : 'Acesso operacional'}</p></div></div>
      <div className="mb-5"><h1 className="text-xl font-semibold">{mode === 'client' ? 'Login do cliente' : 'Entrar no painel'}</h1><p className="mt-1 text-sm text-slate-500">{mode === 'client' ? 'Use a credencial criada para acompanhar seus eventos e operações.' : 'Use o usuário e a senha do seu evento.'}</p></div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-xs text-slate-400">Usuário<input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-amber-400" /></label>
        <label className="block text-xs text-slate-400">Senha<span className="relative mt-1.5 block"><LockKeyhole size={15} className="absolute left-3 top-3.5 text-slate-600"/><input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 py-3 pl-9 pr-3 text-sm text-white outline-none focus:border-amber-400" /></span></label>
        {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
        <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50">{loading ? 'Validando…' : mode === 'client' ? 'Acessar área do cliente' : 'Acessar painel'} {!loading && <ArrowRight size={16}/>}</button>
      </form>
      <p className="mt-6 border-t border-slate-800 pt-4 text-[11px] leading-5 text-slate-600">Acesso protegido. A conta deve estar ativa e vinculada ao escopo autorizado; após a autenticação, o sistema abre automaticamente a área correspondente ao perfil criado no painel.</p>
    </section>
  </main>
}
