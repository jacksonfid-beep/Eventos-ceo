'use client'
import { useEffect,useState } from 'react'
import { BarPOS } from '@/components/admin/BarPOS'
import { GateConsole } from '@/components/admin/GateConsole'

type EventRow={id:string;name:string;barModuleEnabled:boolean;status:string}
export function PlatformOperations(){
  const [events,setEvents]=useState<EventRow[]>([]);const [eventId,setEventId]=useState('');const [tab,setTab]=useState<'Portaria'|'Bar'>('Portaria');const [error,setError]=useState('')
  useEffect(()=>{void fetch('/api/admin/events').then(async(response)=>{const body=await response.json();if(!response.ok)throw new Error(body.error??'Falha ao carregar eventos');setEvents(body.events);setEventId(body.events[0]?.id??'')}).catch((cause)=>setError(cause instanceof Error?cause.message:'Falha de conexão'))},[])
  const current=events.find((item)=>item.id===eventId)
  return <div className="space-y-4"><div className="rounded-xl border border-slate-800 bg-slate-900 p-4"><label className="block text-xs text-slate-400">Evento<select value={eventId} onChange={(e)=>setEventId(e.target.value)} className="mt-1 w-full max-w-xl rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="">Selecione</option>{events.map((item)=><option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}</select></label>{error&&<p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}</div>
  {current&&<><nav className="flex gap-2"><button onClick={()=>setTab('Portaria')} className={`rounded-lg border px-4 py-2 text-xs ${tab==='Portaria'?'border-amber-400 text-amber-300':'border-slate-700 text-slate-400'}`}>Portaria</button>{current.barModuleEnabled&&<button onClick={()=>setTab('Bar')} className={`rounded-lg border px-4 py-2 text-xs ${tab==='Bar'?'border-amber-400 text-amber-300':'border-slate-700 text-slate-400'}`}>Caixa de Fichas (Bar)</button>}</nav>{tab==='Portaria'?<GateConsole eventId={current.id} allowTransfer/>:current.barModuleEnabled?<BarPOS eventId={current.id} role="SUPER_ADMIN"/>:<p className="text-xs text-slate-500">Módulo Bar desativado neste evento.</p>}</>}
  </div>
}
