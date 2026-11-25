'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { KeyRound, Plus, RefreshCw, Save, ShieldCheck, Users } from 'lucide-react'
import { isoToBrasiliaLocalDateTime } from '@/lib/horario-brasilia'
import { EventLotsEditor } from './EventLotsEditor'
import { EventTicketPreview } from './EventTicketPreview'

type AdminLotRow={id:string;name:string;price:number|string;capacity:number;sold:number;reserved:number;active:boolean}

interface EventRow {
  id:string;organizationId:string;name:string;slug:string;category:string;logoUrl:string|null;lots:AdminLotRow[];startsAt:string;endsAt:string|null;salesCutoffAt:string|null;expiresAt:string|null;
  finalReportGeneratedAt:string|null;platformFeePercent:number|string|null;mpCollectorId:string|null;contractorCnpj:string|null;barModuleEnabled:boolean;
  status:string;capacity:number;venueName:string;venueAddress:string|null;timezone:string;ticketPrice:number|string
}
type Notice={kind:'error'|'success';text:string}|null
const input='mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-amber-400'
const label='block text-xs text-slate-400'
const button='inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50'

export function AdminManagement(){
  const [events,setEvents]=useState<EventRow[]>([])
  const [selected,setSelected]=useState('')
  const [notice,setNotice]=useState<Notice>(null)
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [platformClientId,setPlatformClientId]=useState('')
  const [platformToken,setPlatformToken]=useState('')
  const [platformConfigured,setPlatformConfigured]=useState(false)
  const [newCredential,setNewCredential]=useState<{username:string;password:string;role:string}|null>(null)
  const [newRole,setNewRole]=useState<'CONTRATANTE'|'PORTARIA_BAR'>('CONTRATANTE')
  const [newAccessType,setNewAccessType]=useState<'FIXED'|'TEMPORARY'>('FIXED')
  const [newPermissions,setNewPermissions]=useState<string[]>([])
  const [newEmail,setNewEmail]=useState('')
  const emptyForm={salesCutoffAt:'',expiresAt:'',platformFeePercent:'0',contractorCnpj:'',mpCollectorId:'',contractorAccessToken:'',logoUrl:'',barModuleEnabled:false}
  const [form,setForm]=useState(emptyForm)
  const [create,setCreate]=useState({organizationName:'',organizationPersonType:'PJ' as 'PF'|'PJ',organizationDocument:'',name:'',slug:'',category:'Casa de eventos',logoUrl:'',startsAt:'',venueName:'',capacity:'500',price:'89',lotName:'Lote 1',salesCutoffAt:'',expiresAt:'',platformFeePercent:'0',contractorCnpj:'',barModuleEnabled:false})
  const current=useMemo(()=>events.find((event)=>event.id===selected)??null,[events,selected])
  const ticketPrice=Number(create.price)||0
  const feePercent=Number(current?form.platformFeePercent:create.platformFeePercent)||0

  async function load(){
    setLoading(true)
    try{
      const [eventResponse,mpResponse]=await Promise.all([fetch('/api/admin/events'),fetch('/api/admin/platform/mercadopago')])
      const eventBody=await eventResponse.json();if(!eventResponse.ok)throw new Error(eventBody.error??'Falha ao buscar eventos.')
      const list=eventBody.events as EventRow[];setEvents(list);setSelected((value)=>list.some((event)=>event.id===value)?value:list[0]?.id??'')
      const mpBody=await mpResponse.json();if(mpResponse.ok){setPlatformClientId(mpBody.clientId??'');setPlatformConfigured(!!mpBody.configured)}
    }catch(error){setNotice({kind:'error',text:error instanceof Error?error.message:'Falha ao carregar dados.'})}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load()},[])
  useEffect(()=>{if(!current){setForm(emptyForm);return}setForm({salesCutoffAt:current.salesCutoffAt?isoToBrasiliaLocalDateTime(current.salesCutoffAt)??'':'',expiresAt:current.expiresAt?isoToBrasiliaLocalDateTime(current.expiresAt)??'':'',platformFeePercent:String(current.platformFeePercent??0),contractorCnpj:current.contractorCnpj??'',mpCollectorId:current.mpCollectorId??'',contractorAccessToken:'',logoUrl:current.logoUrl??'',barModuleEnabled:current.barModuleEnabled})},[selected])

  async function saveSettings(event:FormEvent){
    event.preventDefault();if(!current)return;setSaving(true);setNotice(null)
    try{const response=await fetch(`/api/admin/events/${current.id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(form)});const body=await response.json();if(!response.ok)throw new Error(body.error??'Falha ao salvar')
      setForm((value)=>({...value,contractorAccessToken:''}));setNotice({kind:'success',text:'Configuração do evento salva. O token, se enviado, foi cifrado no servidor.'});await load()
    }catch(error){setNotice({kind:'error',text:error instanceof Error?error.message:'Falha ao salvar'})}finally{setSaving(false)}
  }
  async function createEvent(event:FormEvent){
    event.preventDefault();setSaving(true);setNotice(null)
    try{const response=await fetch('/api/admin/events',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(create)});const body=await response.json();if(!response.ok)throw new Error(body.error??'Falha ao criar evento');setNotice({kind:'success',text:'Evento criado e publicado na vitrine. Crie as contas de acesso quando estiver pronto.'});await load();if(body.event?.id)setSelected(body.event.id)}
    catch(error){setNotice({kind:'error',text:error instanceof Error?error.message:'Falha ao criar evento'})}finally{setSaving(false)}
  }
  async function savePlatform(event:FormEvent){
    event.preventDefault();setSaving(true);setNotice(null)
    try{const response=await fetch('/api/admin/platform/mercadopago',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:platformClientId,accessToken:platformToken})});const body=await response.json();if(!response.ok)throw new Error(body.error??'Não foi possível salvar');setPlatformToken('');setPlatformConfigured(true);setNotice({kind:'success',text:'Credenciais principais cifradas e armazenadas. Nenhuma chamada ao Mercado Pago foi feita.'})}
    catch(error){setNotice({kind:'error',text:error instanceof Error?error.message:'Falha ao salvar credenciais'})}finally{setSaving(false)}
  }
  async function generateUser(){
    if(!current)return;setSaving(true);setNotice(null)
    try{const response=await fetch(`/api/admin/events/${current.id}/users`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role:newRole,accessType:newRole==='CONTRATANTE'?newAccessType:'TEMPORARY',permissions:newPermissions,email:newEmail||undefined})});const body=await response.json();if(!response.ok)throw new Error(body.error??'Falha ao gerar credencial');setNewCredential({username:body.username,password:body.password,role:body.role});setNewEmail('');setNotice({kind:'success',text:'A credencial é exibida uma única vez e exige troca de senha no primeiro acesso.'})}
    catch(error){setNotice({kind:'error',text:error instanceof Error?error.message:'Falha ao gerar credencial'})}finally{setSaving(false)}
  }
  function updateForm<K extends keyof typeof form>(key:K,value:(typeof form)[K]){setForm((current)=>({...current,[key]:value}))}
  function updateCreate<K extends keyof typeof create>(key:K,value:(typeof create)[K]){setCreate((current)=>({...current,[key]:value}))}
  const previewPrice=Number(create.price)||0
  const previewFee=previewPrice*(Number(current?form.platformFeePercent:create.platformFeePercent)||0)/100

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500">Sistema de gestão on line de eventos</p><h2 className="mt-1 text-lg font-semibold">Eventos, acessos e repasses</h2></div><button onClick={()=>void load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"><RefreshCw size={14}/> Atualizar</button></div>
    {notice&&<p role="status" className={`rounded-lg border p-3 text-xs ${notice.kind==='error'?'border-rose-500/30 bg-rose-500/10 text-rose-200':'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>{notice.text}</p>}
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><div className="flex items-center gap-2"><ShieldCheck size={17} className="text-amber-300"/><h3 className="text-sm font-semibold">Conta principal da plataforma · Mercado Pago</h3></div><p className="mt-2 text-xs leading-5 text-slate-500">Somente o Super Admin pode configurar. O Access Token é cifrado no servidor e nunca volta para o navegador. Salvar não testa nem conecta a conta.</p><form onSubmit={savePlatform} className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end"><label className={label}>Client ID<input required value={platformClientId} onChange={(e)=>setPlatformClientId(e.target.value)} className={input} /></label><label className={label}>Access Token {platformConfigured&&<span className="text-emerald-400">(credencial salva; deixe vazio para não substituir)</span>}<input required={!platformConfigured} type="password" autoComplete="new-password" value={platformToken} onChange={(e)=>setPlatformToken(e.target.value)} placeholder={platformConfigured?'••••••••••••••••':'Cole o token da conta da plataforma'} className={input} /></label><button className={button} disabled={saving||!platformToken}><Save size={14}/>Salvar credenciais</button></form><p className="mt-2 text-[10px] text-slate-600">Estado: {platformConfigured?'credenciais cadastradas (não validadas)':'não configurado'}. O checkout usa o token OAuth do contratante e a comissão do evento.</p></section>
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h3 className="text-sm font-semibold">Criar evento e publicar vitrine</h3><p className="mt-1 text-xs text-slate-500">Horários digitados no campo são interpretados estritamente como Brasília.</p><form onSubmit={createEvent} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className={label}>Organização<input required value={create.organizationName} onChange={(e)=>updateCreate('organizationName',e.target.value)} className={input}/></label><label className={label}>Tipo do titular<select value={create.organizationPersonType} onChange={(e)=>updateCreate('organizationPersonType',e.target.value as 'PF'|'PJ')} className={input}><option value="PJ">Pessoa jurídica · CNPJ</option><option value="PF">Pessoa física · CPF</option></select></label>
        <label className={label}>{create.organizationPersonType==='PF'?'CPF do titular':'CNPJ do titular'}<input required maxLength={18} value={create.organizationDocument} onChange={(e)=>updateCreate('organizationDocument',e.target.value)} className={input}/><span className="mt-1 block text-[10px] text-slate-600">Eventos futuros deste titular serão vinculados ao mesmo documento.</span></label><label className={label}>Nome do evento<input required value={create.name} onChange={(e)=>updateCreate('name',e.target.value)} className={input}/></label>
        <label className={label}>Slug público<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={create.slug} onChange={(e)=>updateCreate('slug',e.target.value)} className={input}/></label><label className={label}>Categoria<input value={create.category} onChange={(e)=>updateCreate('category',e.target.value)} className={input}/></label>
        <label className={`${label} sm:col-span-2`}>Logo própria do evento · URL HTTPS ou caminho público local<input maxLength={1000} value={create.logoUrl} onChange={(e)=>updateCreate('logoUrl',e.target.value)} placeholder="https://.../logo.png ou /event-logos/logo.svg" className={input}/><span className="mt-1 block text-[10px] text-slate-600">Será exibida na página pública de compra e no ingresso nominal.</span></label>
        <label className={label}>Início · Brasília<input required type="datetime-local" value={create.startsAt} onChange={(e)=>updateCreate('startsAt',e.target.value)} className={input}/></label><label className={label}>Local<input required value={create.venueName} onChange={(e)=>updateCreate('venueName',e.target.value)} className={input}/></label>
        <label className={label}>Capacidade<input required type="number" min="1" value={create.capacity} onChange={(e)=>updateCreate('capacity',e.target.value)} className={input}/></label><label className={label}>Preço do lote (R$)<input required type="number" min="0" step="0.01" value={create.price} onChange={(e)=>updateCreate('price',e.target.value)} className={input}/></label>
        <label className={label}>Nome do lote<input value={create.lotName} onChange={(e)=>updateCreate('lotName',e.target.value)} className={input}/></label><label className={label}>Comissão plataforma (%)<input required type="number" min="0" max="100" step="0.01" value={create.platformFeePercent} onChange={(e)=>updateCreate('platformFeePercent',e.target.value)} className={input}/></label>
        <label className={label}>Corte de vendas · Brasília<input type="datetime-local" value={create.salesCutoffAt} onChange={(e)=>updateCreate('salesCutoffAt',e.target.value)} className={input}/></label><label className={label}>Expiração final · Brasília<input type="datetime-local" value={create.expiresAt} onChange={(e)=>updateCreate('expiresAt',e.target.value)} className={input}/></label>
        <label className={label}>CNPJ do contratante<input maxLength={18} value={create.contractorCnpj} onChange={(e)=>updateCreate('contractorCnpj',e.target.value.toUpperCase())} className={input}/></label><label className="flex items-center gap-2 pt-6 text-xs text-slate-300"><input type="checkbox" checked={create.barModuleEnabled} onChange={(e)=>updateCreate('barModuleEnabled',e.target.checked)} className="accent-amber-400"/> Módulo Bar & Fichas: Ativado</label>
        <div className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs"><p className="font-medium text-slate-300">Simulador de divisão em tempo real</p><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-slate-500"><span>Cliente paga: <b className="text-slate-200">R$ {previewPrice.toFixed(2)}</b></span><span>Plataforma: <b className="text-amber-300">R$ {previewFee.toFixed(2)}</b></span><span>Contratante: <b className="text-emerald-300">R$ {(previewPrice-previewFee).toFixed(2)}</b></span></div><p className="mt-1 text-[10px] text-slate-600">Simulação antes das tarifas do Mercado Pago; sem cobrança real.</p></div>
        <button disabled={saving||loading} className={`${button} sm:col-span-2`}><Plus size={14}/> Criar evento publicado</button>
      </form></section>
      <section className="space-y-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><label className={label}>Selecionar evento para configuração<select value={selected} onChange={(e)=>{setSelected(e.target.value);setNewCredential(null)}} className={input}><option value="">Selecione…</option>{events.map((event)=><option key={event.id} value={event.id}>{event.name} · {event.status}</option>)}</select></label>
          {current&&<><form onSubmit={saveSettings} className="mt-4 grid gap-3 sm:grid-cols-2"><label className={`${label} sm:col-span-2`}>Logo própria do evento · URL HTTPS ou caminho público local<input maxLength={1000} value={form.logoUrl} onChange={(e)=>updateForm('logoUrl',e.target.value)} placeholder="https://.../logo.png ou /event-logos/logo.svg" className={input}/><span className="mt-1 block text-[10px] text-slate-600">A logo aparece na página pública de compra e no ingresso nominal.</span></label><label className={label}>Corte de vendas · Brasília<input type="datetime-local" value={form.salesCutoffAt} onChange={(e)=>updateForm('salesCutoffAt',e.target.value)} className={input}/></label><label className={label}>Expiração final · Brasília<input type="datetime-local" value={form.expiresAt} onChange={(e)=>updateForm('expiresAt',e.target.value)} className={input}/></label><label className={label}>CNPJ do contratante<input maxLength={18} value={form.contractorCnpj} onChange={(e)=>updateForm('contractorCnpj',e.target.value.toUpperCase())} className={input}/></label><label className={label}>ID/Collector Mercado Pago<input value={form.mpCollectorId} onChange={(e)=>updateForm('mpCollectorId',e.target.value)} className={input}/></label><label className={label}>Token OAuth do contratante<input type="password" autoComplete="new-password" value={form.contractorAccessToken} onChange={(e)=>updateForm('contractorAccessToken',e.target.value)} placeholder="Não é exibido após salvar" className={input}/></label><label className={label}>Percentual da plataforma (%)<input type="number" min="0" max="100" step="0.01" value={form.platformFeePercent} onChange={(e)=>updateForm('platformFeePercent',e.target.value)} className={input}/></label><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={form.barModuleEnabled} onChange={(e)=>updateForm('barModuleEnabled',e.target.checked)} className="accent-amber-400"/> Módulo Bar & Fichas: Ativado</label><div className="flex items-end"><button disabled={saving} className={button}><Save size={14}/> Salvar configuração</button></div></form>
            <EventLotsEditor key={current.id} eventId={current.id} lots={current.lots??[]} onSaved={(lots)=>setEvents((rows)=>rows.map((row)=>row.id===current.id?{...row,lots}:row))}/>
            <EventTicketPreview event={current} logoUrl={form.logoUrl}/>
            <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs"><p className="font-medium text-slate-300">Split simulado por ingresso</p><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-slate-500"><span>Cliente paga: <b className="text-slate-200">R$ {Number(current.ticketPrice).toFixed(2)}</b></span><span>Plataforma: <b className="text-amber-300">R$ {(Number(current.ticketPrice)*feePercent/100).toFixed(2)}</b></span><span>Repasse estimado: <b className="text-emerald-300">R$ {(Number(current.ticketPrice)*(1-feePercent/100)).toFixed(2)}</b></span></div><p className="mt-1 text-[10px] text-slate-600">Checkout Pro envia marketplace_fee, conforme integração oficial. Tarifa do provedor não está incluída.</p></div>
            <div className="mt-5 border-t border-slate-800 pt-4"><h4 className="text-xs font-semibold">Gerador de login/senha com escopo</h4><div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"><select value={newRole} onChange={(e)=>setNewRole(e.target.value as typeof newRole)} className={input}><option value="CONTRATANTE">CONTRATANTE</option><option value="PORTARIA_BAR">PORTARIA_BAR</option></select><select value={newAccessType} disabled={newRole==='PORTARIA_BAR'} onChange={(e)=>setNewAccessType(e.target.value as typeof newAccessType)} className={input}><option value="FIXED">Fixo · organização</option><option value="TEMPORARY">Temporário · evento</option></select><input type="email" value={newEmail} onChange={(e)=>setNewEmail(e.target.value)} placeholder="E-mail opcional" className={input}/><button disabled={saving} onClick={()=>void generateUser()} type="button" className={button}><Users size={14}/>Gerar acesso</button></div><p className="mt-2 text-[10px] text-slate-600">Acesso fixo usa o CPF/CNPJ da organização e pode alternar entre eventos. Acesso temporário fica limitado ao evento e expira automaticamente.</p><div className="mt-3 grid gap-2 sm:grid-cols-2"><p className="sm:col-span-2 text-[10px] uppercase tracking-wide text-slate-500">Permissões deste login</p>{[['sales.view','Ver vendas'],['finance.organizer.view','Ver repasse do contratante'],['finance.platform.view','Ver valor da plataforma'],['checkins.view','Ver check-ins'],['gate.operate','Operar portaria'],['bar.operate','Operar bar/caixa'],['reports.export','Exportar relatórios'],['users.manage','Gerenciar usuários']].map(([value,label])=><label key={value} className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={newPermissions.includes(value)} onChange={(e)=>setNewPermissions((current)=>e.target.checked?[...new Set([...current,value])]:current.filter((item)=>item!==value))} className="accent-amber-400"/>{label}</label>)}</div>{newCredential&&<div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 font-mono text-xs"><p className="mb-2 font-sans font-semibold text-amber-300">{newCredential.role} · credencial exibida uma única vez</p><p>Usuário: <b className="select-all text-white">{newCredential.username}</b></p><p className="mt-1">Senha temporária: <b className="select-all text-white">{newCredential.password}</b></p><button onClick={()=>setNewCredential(null)} className="mt-2 font-sans text-[10px] text-slate-500 underline">Ocultar credencial</button></div>}</div>
          </>}
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h3 className="text-sm font-semibold">Regras operacionais</h3><ul className="mt-3 space-y-2 text-xs leading-5 text-slate-500"><li>• O corte fecha apenas novas vendas online; Portaria e Bar continuam ativos até encerrar o evento.</li><li>• Ao gerar relatórios finais ou chegar a `expires_at`, o evento é encerrado e os logins CONTRATANTE são desativados.</li><li>• Tokens de vendedores e da plataforma são guardados cifrados; o formulário não os grava no navegador.</li></ul></div>
      </section>
    </div>
  </div>
}
