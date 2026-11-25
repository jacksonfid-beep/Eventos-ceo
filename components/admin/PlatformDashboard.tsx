'use client'

import Image from 'next/image'
import { useState } from 'react'
import { AlertTriangle, BarChart3, Bell, CalendarDays, ClipboardCheck, FileText, LayoutDashboard, LogOut, Plus, Settings2, Users } from 'lucide-react'
import { AdminManagement } from '@/components/admin/AdminManagement'
import { PlatformOperations } from '@/components/admin/PlatformOperations'
import { ReconciliationQueue } from '@/components/admin/ReconciliationQueue'
import { CrmParticipantes } from '@/components/modules/CrmParticipantes'
import { VisaoGeral } from '@/components/modules/VisaoGeral'

type AdminTab = 'Visão geral' | 'CRM de participantes' | 'Configuração & acesso' | 'Operação de eventos' | 'Reconciliação'
const tabs: { label: AdminTab; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { label: 'Visão geral', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { label: 'CRM de participantes', shortLabel: 'Clientes', icon: Users },
  { label: 'Configuração & acesso', shortLabel: 'Configurações', icon: Settings2 },
  { label: 'Operação de eventos', shortLabel: 'Operação', icon: ClipboardCheck },
  { label: 'Reconciliação', shortLabel: 'Financeiro', icon: BarChart3 },
]

export function PlatformDashboard() {
  const [tab, setTab] = useState<AdminTab>('Visão geral')
  const active = tabs.find((item) => item.label === tab) ?? tabs[0]
  const isOverview = tab === 'Visão geral'
  return <main className="min-h-screen bg-[#f3f7fc] text-[#102c55]">
    <header className="border-b border-[#d9e4f0] bg-white">
      <div className="flex items-center justify-between px-4 py-4 lg:px-8">
        <div className="flex items-center gap-4"><Image src="/brand-mark.png" alt="Logo CEO IA - FUTURE TECH" width={182} height={189} priority className="size-11 rounded-xl object-cover"/><div><b className="block text-sm tracking-tight">CEO IA - FUTURE TECH</b><span className="block text-[10px] text-[#74849b]">Sistema de gestão on line de eventos</span></div></div>
        <div className="hidden items-center gap-4 md:flex"><div className="flex items-center gap-2 border border-[#d9e4f0] bg-[#fbfdff] px-4 py-2 text-xs font-semibold text-[#203a62]"><CalendarDays size={16} className="text-[#1464c4]"/>Período atual<ChevronDownIcon/></div><button className="relative p-2 text-[#17365f]" aria-label="Notificações"><Bell size={20}/><span className="absolute right-0 top-0 flex size-4 items-center justify-center bg-[#e34d4d] text-[9px] font-bold text-white">3</span></button><div className="border-l border-[#d9e4f0] pl-4"><b className="block text-xs">Administrador</b><span className="text-[10px] text-[#74849b]">Acesso da plataforma</span></div><button onClick={async()=>{await fetch('/api/auth/logout',{method:'POST'});window.location.assign('/login')}} aria-label="Sair" title="Sair" className="border border-[#d9e4f0] p-2 text-[#74849b] hover:text-[#1464c4]"><LogOut size={15}/></button></div>
      </div>
    </header>
    <div className="flex">
      <aside className="hidden min-h-[calc(100vh-76px)] w-64 shrink-0 border-r border-[#d9e4f0] bg-white px-4 py-7 lg:block"><div className="mb-8 flex h-[252px] items-center justify-center overflow-hidden rounded-xl bg-[#183c7b] p-4"><Image src="/brand-mark.png" alt="Logo CEO IA - FUTURE TECH" width={182} height={189} className="h-[190px] w-[182px] rounded-[24px] object-cover"/></div><nav className="space-y-1" aria-label="Navegação principal">{tabs.map(({label,shortLabel,icon:Icon})=><button key={label} onClick={()=>setTab(label)} className={`flex w-full items-center gap-3 border-l-2 px-3 py-3 text-left text-sm font-semibold transition ${tab===label?'border-[#1464c4] bg-[#eef5fd] text-[#1464c4]':'border-transparent text-[#304766] hover:border-[#bdd2e8] hover:bg-[#f5f8fc]'}`}><Icon size={17}/>{shortLabel}</button>)}</nav><div className="mt-10 border-t border-[#d9e4f0] pt-4"><button className="flex items-center gap-3 px-3 py-2 text-xs text-[#74849b]"><FileText size={15}/> Ajuda e suporte</button></div></aside>
      <section className="min-w-0 flex-1"><div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-8 lg:py-10">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-5"><div><p className="text-xs uppercase tracking-[.18em] text-[#1464c4]">{isOverview?'Workspace / Eventos':active.shortLabel}</p><h1 className="mt-2 text-2xl font-semibold tracking-[-.04em] text-[#102c55] sm:text-3xl">{isOverview?'Eventos':'Olá, Administrador.'}</h1><p className="mt-2 text-sm text-[#65758d]">{isOverview?'Acompanhe seus eventos, vendas e operação em um só lugar.':'Aqui está o panorama da operação dos seus eventos.'}</p><p className="mt-2 inline-flex items-center gap-2 text-[10px] text-[#74849b]"><CalendarDays size={13} className="text-[#1464c4]"/>Dados atualizados pelo PostgreSQL</p></div>
          {isOverview?<div className="flex flex-wrap items-center justify-end gap-3"><div className="flex items-center gap-3 border border-[#d9e4f0] bg-white px-3 py-2"><Image src="/brand-mark.png" alt="" width={182} height={189} className="size-[62px] shrink-0 rounded-xl object-cover"/><div><b className="block text-xs tracking-tight text-[#172e50] sm:text-sm">CEO IA - FUTURE TECH</b><span className="mt-1 block whitespace-nowrap text-[9px] text-[#74849b] sm:text-[10px]">Sistema de gestão online para eventos</span></div></div><button onClick={()=>setTab('Configuração & acesso')} className="inline-flex items-center gap-2 rounded-lg bg-[#286bd1] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#1e5db8]"><Plus size={16}/>Criar evento</button></div>:<div className="flex items-center gap-2 border border-[#d9e4f0] bg-white px-3 py-2 text-[10px] text-[#65758d]"><CalendarDays size={14} className="text-[#1464c4]"/>Dados atualizados pelo PostgreSQL</div>}
        </div>
        <div className="mb-6 flex gap-1 overflow-x-auto border-b border-[#d9e4f0] lg:hidden">{tabs.map(({label,shortLabel})=><button key={label} onClick={()=>setTab(label)} className={`shrink-0 border-b-2 px-3 py-3 text-xs font-semibold ${tab===label?'border-[#1464c4] text-[#1464c4]':'border-transparent text-[#74849b]'}`}>{shortLabel}</button>)}</div>{tab==='Visão geral'&&<VisaoGeral/>}{tab==='CRM de participantes'&&<CrmParticipantes/>}{tab==='Configuração & acesso'&&<AdminManagement/>}{tab==='Operação de eventos'&&<><div className="mb-4 flex items-center gap-2 text-xs text-[#65758d]"><ClipboardCheck size={14} className="text-[#1464c4]"/>A operação de portaria e bar é isolada por evento.</div><PlatformOperations/></>}{tab==='Reconciliação'&&<ReconciliationQueue/>}<footer className="mt-10 border-t border-[#d9e4f0] pt-4 text-[10px] text-[#8795a8]">CEO IA - FUTURE TECH · Sistema de gestão on line de eventos</footer></div></section>
    </div>
  </main>
}

function ChevronDownIcon() { return <span className="ml-1 text-[#1464c4]">⌄</span> }
