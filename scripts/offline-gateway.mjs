#!/usr/bin/env node
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { package: { type: 'string' }, port: { type: 'string', default: '8787' }, state: { type: 'string' } } })
if (!values.package) { console.error('Uso: node scripts/offline-gateway.mjs --package portaria-offline-evento.json [--port 8787]'); process.exit(1) }
const packagePath = values.package
const statePath = values.state ?? join(dirname(packagePath), `${packagePath.split('/').pop().replace(/\.json$/i, '')}.checkins.json`)
const secret = process.env.OFFLINE_PACKAGE_SECRET ?? process.env.AUTH_SESSION_SECRET
if (!secret) { console.error('Configure OFFLINE_PACKAGE_SECRET ou AUTH_SESSION_SECRET para validar o pacote.'); process.exit(1) }

const offlinePackage = JSON.parse(readFileSync(packagePath, 'utf8'))
const unsigned = { ...offlinePackage }
delete unsigned.signature
const expected = createHmac('sha256', secret).update(JSON.stringify(unsigned)).digest('hex')
const received = Buffer.from(String(offlinePackage.signature ?? ''), 'hex')
const expectedBuffer = Buffer.from(expected, 'hex')
if (received.length !== expectedBuffer.length || !timingSafeEqual(received, expectedBuffer)) { console.error('Pacote offline inválido: assinatura não confere.'); process.exit(1) }
if (!offlinePackage.validUntil || Date.parse(offlinePackage.validUntil) <= Date.now()) { console.error('Pacote offline expirado. Gere um novo pacote para este evento.'); process.exit(1) }

let state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { eventId: offlinePackage.eventId, packageSignature: offlinePackage.signature, checkins: [] }
if (state.eventId !== offlinePackage.eventId || state.packageSignature !== offlinePackage.signature) state = { eventId: offlinePackage.eventId, packageSignature: offlinePackage.signature, checkins: [] }
const ticketMap = new Map(offlinePackage.tickets.map((ticket) => [ticket.code.toUpperCase(), ticket]))
const saveState = () => { const temp = `${statePath}.tmp`; writeFileSync(temp, JSON.stringify(state, null, 2)); renameSync(temp, statePath) }
const send = (res, status, payload, headers = {}) => { const body = JSON.stringify(payload); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...headers }); res.end(body) }
const readBody = (req) => new Promise((resolve, reject) => { let body = ''; req.on('data', (chunk) => { body += chunk; if (body.length > 10000) reject(new Error('payload too large')) }); req.on('end', () => { try { resolve(JSON.parse(body || '{}')) } catch { reject(new Error('invalid json')) } }); req.on('error', reject) })
const html = `<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portaria offline · ${offlinePackage.eventName}</title><style>body{font:16px system-ui;background:#07111f;color:#e5edf7;margin:0;padding:22px}main{max-width:640px;margin:auto}h1{font-size:24px}p{color:#9fb0c4;font-size:13px}form{display:flex;gap:8px;margin:26px 0}input,button{font:inherit;padding:14px;border-radius:10px;border:1px solid #33445d}input{background:#0d1929;color:#fff;flex:1}button{background:#fbbf24;color:#142033;font-weight:800;cursor:pointer}.card{padding:18px;border:1px solid #263a55;border-radius:15px;background:#0d1929}.ok{color:#86efac}.bad{color:#fda4af}.small{font-size:11px} </style><main><p>PORTARIA OFFLINE · ${offlinePackage.eventName}</p><h1>Validação local</h1><p>Conecte os dois tablets ao Wi-Fi desta máquina. As validações ficam compartilhadas neste gateway.</p><form id="form"><input id="code" autocomplete="off" autofocus placeholder="Escaneie ou digite o código"><button>Validar</button></form><div id="result" class="card">${offlinePackage.tickets.length} ingressos carregados · ${state.checkins.length} entradas registradas</div><script>const f=document.getElementById('form'),i=document.getElementById('code'),r=document.getElementById('result');f.onsubmit=async e=>{e.preventDefault();const res=await fetch('/api/checkin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:i.value,deviceReference:navigator.userAgent.slice(0,100)})});const b=await res.json();r.className='card '+(res.ok?'ok':'bad');r.innerHTML=res.ok?'Entrada liberada: '+b.ticket.name+'<br><span class="small">'+b.ticket.code+'</span>':(b.error||'Não autorizado');i.select()}</script></main></html>`

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' }); return res.end() }
  if (req.method === 'GET' && req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html) }
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, eventId: offlinePackage.eventId, eventName: offlinePackage.eventName, tickets: offlinePackage.tickets.length, checkins: state.checkins.length })
  if (req.method === 'GET' && req.url === '/api/checkins') return send(res, 200, { eventId: offlinePackage.eventId, packageSignature: offlinePackage.signature, checkins: state.checkins })
  if (req.method === 'POST' && req.url === '/api/checkin') {
    try {
      const body = await readBody(req); let raw = String(body.code ?? '').trim(); try { raw = new URL(raw).searchParams.get('validacao') ?? raw } catch {}
      if (raw.startsWith('TICKET:')) raw = raw.slice(7); const code = raw.split('.')[0].toUpperCase(); const ticket = ticketMap.get(code)
      if (!ticket) return send(res, 404, { error: 'Ingresso não encontrado neste pacote offline.' })
      if (state.checkins.some((item) => item.code === code)) return send(res, 409, { error: 'Este ingresso já foi utilizado.', ticket })
      const checkin = { code, checkedAt: new Date().toISOString(), gateName: String(body.gateName ?? 'Portaria offline').slice(0, 120), deviceReference: String(body.deviceReference ?? 'tablet').slice(0, 120) }
      state.checkins.push(checkin); saveState(); return send(res, 200, { ok: true, ticket, checkin })
    } catch { return send(res, 400, { error: 'Solicitação inválida.' }) }
  }
  send(res, 404, { error: 'Rota não encontrada.' })
})
server.listen(Number(values.port), '0.0.0.0', () => console.log(`Portaria offline disponível em http://0.0.0.0:${values.port} · ${offlinePackage.eventName}`))
