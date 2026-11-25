import { inTransaction, query } from '@/lib/db'
import { getSession } from '@/lib/session'
import { canAccessEvent, hasPermission, jsonError, sameOriginOrError } from '@/lib/authorization'
import { isValidCpf, isUuid, normalizeCpf } from '@/lib/validation'
import { verifyTicketCodeSignature } from '@/lib/ticket-security'

export const runtime = 'nodejs'
type RouteContext = { params: Promise<{ eventId: string }> }

async function access(eventId: string, allowHistoricalRead = false) {
  if (!isUuid(eventId)) return { user: null, error: jsonError('Identificador de evento inválido.',400) }
  const user = await getSession()
  if (!user || !canAccessEvent(user,eventId) || !hasPermission(user,'gate.operate') || !['SUPER_ADMIN','CONTRATANTE','PORTARIA_BAR'].includes(user.role)) {
    return { user:null,error:jsonError('Sem acesso à portaria deste evento.',user?403:401) }
  }
  const event = await query<{name:string;status:string;organization_id:string;starts_at:Date}>(`SELECT name,status::text AS status,organization_id,starts_at FROM events
    WHERE id=$1 AND ($2::text='SUPER_ADMIN' OR (organization_id=$3 AND ($4::uuid IS NULL OR id=$4)))`,[eventId,user.role,user.organizationId,user.eventId])
  if (!event.rowCount) return { user:null,error:jsonError('Evento não encontrado.',404) }
  if (['encerrado','finished','cancelled'].includes(event.rows[0].status) && !(allowHistoricalRead&&user.role==='SUPER_ADMIN')) {
    return { user:null,error:jsonError('Evento encerrado.',409) }
  }
  return { user,event:event.rows[0] }
}

export async function GET(request: Request,{params}:RouteContext) {
  const {eventId}=await params
  const auth=await access(eventId,true)
  if(auth.error)return auth.error
  try {
    const search=new URL(request.url).searchParams.get('q')?.trim()??''
    const cpfSearch=search.replace(/\D/g,'')
    const report=new URL(request.url).searchParams.get('report')==='1'
    const select=`SELECT t.id,t.public_code AS code,t.status::text AS status,t.issued_at AS "issuedAt",p.full_name AS name,
      '***.***.***-'||right(t.cpf::text,2) AS cpf,l.name AS lot,ci.checked_in_at AS "checkedInAt",ci.gate_name AS gate
      FROM tickets t JOIN participants p ON p.id=t.participant_id JOIN ticket_lots l ON l.id=t.lot_id
      LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
      WHERE t.event_id=$1 AND ($2='' OR t.public_code ILIKE '%'||$2||'%' OR p.full_name ILIKE '%'||$2||'%' OR ($3<>'' AND t.cpf::text LIKE '%'||$3||'%'))
      ORDER BY lower(p.full_name),t.cpf`
    const rows=report
      ? await query(`${select}`,[eventId,search,cpfSearch])
      : await query(`${select} LIMIT 300`,[eventId,search,cpfSearch])
    const counts=await query(`SELECT COUNT(*) FILTER(WHERE t.status='valid')::int AS issued,
      COUNT(*) FILTER(WHERE t.status='valid' AND ci.ticket_id IS NOT NULL)::int AS checked_in
      FROM tickets t LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id WHERE t.event_id=$1`,[eventId])
    const readOnly=['encerrado','finished','cancelled'].includes(auth.event.status)
    return Response.json({event:auth.event.name,tickets:rows.rows,counts:counts.rows[0],readOnly,report})
  } catch(error) {
    console.error('Erro ao consultar portaria:',error instanceof Error?error.message:'erro interno')
    return jsonError('Portaria indisponível.',503)
  }
}

export async function POST(request:Request,{params}:RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const {eventId}=await params
  const auth=await access(eventId)
  if(auth.error)return auth.error
  try {
    const body=await request.json() as {code?:string;gateName?:string}
    const rawCode=body.code?.trim()??''
    let signedValue=rawCode
    try { signedValue = new URL(rawCode).searchParams.get('validacao') ?? rawCode } catch { /* código digitado */ }
    if(signedValue.startsWith('TICKET:')) signedValue=signedValue.slice(7)
    const [codePart, signature] = signedValue.toUpperCase().split('.')
    const code=codePart?.trim()??''
    if(!code)return jsonError('Informe ou escaneie o código do ingresso.',400)
    const result=await inTransaction(async(client)=>{
      const event=await client.query<{status:string}>(`SELECT status::text AS status FROM events WHERE id=$1 FOR UPDATE`,[eventId])
      if(!event.rowCount||['encerrado','finished','cancelled'].includes(event.rows[0].status))throw new Error('EVENT_CLOSED')
      const ticket=await client.query<{id:string;event_id:string;name:string;checked_in_at:Date|null}>(`SELECT t.id,t.event_id,p.full_name AS name,ci.checked_in_at FROM tickets t
        JOIN participants p ON p.id=t.participant_id LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
        WHERE t.event_id=$1 AND t.public_code=$2 AND t.status='valid' FOR UPDATE OF t`,[eventId,code])
      if(!ticket.rowCount)throw new Error('TICKET_INVALID')
      if(signature && !verifyTicketCodeSignature(code,ticket.rows[0].event_id,signature))throw new Error('QR_INVALID')
      if(ticket.rows[0].checked_in_at)throw new Error('ALREADY_USED')
      await client.query('INSERT INTO ticket_checkins(ticket_id,gate_name,operator_reference) VALUES($1,$2,$3)',[ticket.rows[0].id,(body.gateName?.trim()||'Portaria principal').slice(0,120),auth.user?.id??null])
      return ticket.rows[0].name
    })
    return Response.json({ok:true,name:result})
  } catch(error) {
    if(error instanceof Error&&error.message==='TICKET_INVALID')return jsonError('Ingresso não encontrado ou inválido.',404)
    if(error instanceof Error&&error.message==='QR_INVALID')return jsonError('QR Code adulterado ou incompatível com este evento.',409)
    if(error instanceof Error&&error.message==='ALREADY_USED')return jsonError('Este ingresso já foi utilizado.',409)
    if(error instanceof Error&&error.message==='EVENT_CLOSED')return jsonError('Evento encerrado; novos check-ins estão bloqueados.',409)
    console.error('Falha ao registrar check-in:',error instanceof Error?error.message:'erro interno')
    return jsonError('Não foi possível registrar a entrada.',503)
  }
}

export async function PATCH(request:Request,{params}:RouteContext) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const {eventId}=await params
  const auth=await access(eventId)
  if(auth.error)return auth.error
  if(!auth.user||!['SUPER_ADMIN','CONTRATANTE'].includes(auth.user.role))return jsonError('Somente o contratante pode alterar a titularidade.',403)
  try {
    const body=await request.json() as {ticketId?:string;cpf?:string;fullName?:string}
    const ticketId=body.ticketId??''
    const cpf=normalizeCpf(body.cpf)
    const fullName=typeof body.fullName==='string'?body.fullName.trim():''
    if(!isUuid(ticketId)||!isValidCpf(cpf)||!fullName||fullName.length>200)return jsonError('Informe ingresso, CPF válido e nome completo do novo titular.',400)
    const result=await inTransaction(async(client)=>{
      const event=await client.query<{organization_id:string;starts_at:Date;status:string}>(`SELECT organization_id,starts_at,status::text AS status FROM events WHERE id=$1 FOR UPDATE`,[eventId])
      if(!event.rowCount||['encerrado','finished','cancelled'].includes(event.rows[0].status))throw new Error('EVENT_CLOSED')
      if(new Date(event.rows[0].starts_at).getTime()<=Date.now())throw new Error('EVENT_STARTED')
      const ticket=await client.query<{id:string;cpf:string;checked_in_at:Date|null}>(`SELECT t.id,t.cpf::text AS cpf,ci.checked_in_at FROM tickets t
        LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id WHERE t.id=$1 AND t.event_id=$2 AND t.status='valid' FOR UPDATE OF t`,[ticketId,eventId])
      if(!ticket.rowCount)throw new Error('TICKET_INVALID')
      if(ticket.rows[0].checked_in_at)throw new Error('ALREADY_CHECKED_IN')
      if(ticket.rows[0].cpf.trim()===cpf)throw new Error('CPF_UNCHANGED')
      const duplicate=await client.query('SELECT 1 FROM tickets WHERE event_id=$1 AND cpf=$2 AND id<>$3',[eventId,cpf,ticketId])
      if(duplicate.rowCount)throw new Error('CPF_ALREADY_USED')
      let participant=await client.query<{id:string;full_name:string}>('SELECT id,full_name FROM participants WHERE organization_id=$1 AND cpf=$2 FOR UPDATE',[event.rows[0].organization_id,cpf])
      if(!participant.rowCount) {
        participant=await client.query<{id:string;full_name:string}>(`INSERT INTO participants(organization_id,cpf,full_name)
          VALUES($1,$2,$3) ON CONFLICT(organization_id,cpf) DO NOTHING RETURNING id,full_name`,[event.rows[0].organization_id,cpf,fullName])
        if(!participant.rowCount)participant=await client.query<{id:string;full_name:string}>('SELECT id,full_name FROM participants WHERE organization_id=$1 AND cpf=$2 FOR UPDATE',[event.rows[0].organization_id,cpf])
      }
      await client.query('UPDATE tickets SET participant_id=$3,cpf=$4 WHERE id=$1 AND event_id=$2',[ticketId,eventId,participant.rows[0].id,cpf])
      return {name:participant.rows[0].full_name}
    })
    return Response.json({ok:true,name:result.name})
  } catch(error) {
    const message=error instanceof Error?error.message:''
    if(message==='EVENT_CLOSED')return jsonError('Evento encerrado; a titularidade não pode ser alterada.',409)
    if(message==='EVENT_STARTED')return jsonError('A titularidade só pode ser alterada antes do início do evento.',409)
    if(message==='TICKET_INVALID')return jsonError('Ingresso válido não encontrado neste evento.',404)
    if(message==='ALREADY_CHECKED_IN')return jsonError('Não é possível alterar ingresso que já teve check-in.',409)
    if(message==='CPF_UNCHANGED')return jsonError('O CPF informado é igual ao CPF atual do ingresso.',409)
    if(message==='CPF_ALREADY_USED')return jsonError('Este CPF já possui ingresso para o evento.',409)
    console.error('Falha ao alterar titularidade:',message||'erro interno')
    return jsonError('Não foi possível alterar a titularidade.',503)
  }
}
