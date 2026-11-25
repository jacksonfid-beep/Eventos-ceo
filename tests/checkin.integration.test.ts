import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { signTicketCode } from '@/lib/ticket-security'
import { CPFS, closeDb, db, hasTestDb, resetDb, seedEvent, seedTicket, uuid, type Seed } from './helpers/db'
import type { SessionUser } from '@/lib/session'

vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
import { getSession } from '@/lib/session'

const suite = hasTestDb ? describe : describe.skip
const BASE = 'https://app.test'

function user(seed: Seed, over: Partial<SessionUser> = {}): SessionUser {
  return { id: uuid(), username: 'portaria', role: 'PORTARIA_BAR', organizationId: seed.orgId, eventId: seed.eventId,
    accessType: 'FIXED', permissions: ['gate.operate'], mustChangePassword: false, sessionVersion: 1,
    exp: Math.floor(Date.now() / 1000) + 3600, ...over }
}
const login = (u: SessionUser | null) => vi.mocked(getSession).mockResolvedValue(u)

async function gate(method: 'POST' | 'PATCH' | 'GET', seed: Seed, body?: unknown, headers: Record<string, string> = {}) {
  const route = await import('@/app/api/admin/events/[eventId]/gate/route')
  const req = new Request(`${BASE}/api/admin/events/${seed.eventId}/gate`, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  return route[method](req, { params: Promise.resolve({ eventId: seed.eventId }) })
}
async function sync(seed: Seed, checkins: unknown) {
  const route = await import('@/app/api/admin/events/[eventId]/gate/offline-sync/route')
  const req = new Request(`${BASE}/sync`, { method: 'POST', body: JSON.stringify({ checkins }) })
  return route.POST(req, { params: Promise.resolve({ eventId: seed.eventId }) })
}
const checkins = async () => Number((await db().query('SELECT count(*) AS n FROM ticket_checkins')).rows[0].n)

suite('portaria / check-in (PostgreSQL real)', () => {
  let seed: Seed

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await resetDb()
    seed = await seedEvent()
    login(user(seed))
  })
  afterAll(async () => { await closeDb() })

  describe('acesso', () => {
    it('401 sem sessão', async () => {
      login(null)
      expect((await gate('POST', seed, { code: 'X' })).status).toBe(401)
    })
    it('403 sem a permissão gate.operate', async () => {
      login(user(seed, { permissions: [] }))
      expect((await gate('POST', seed, { code: 'X' })).status).toBe(403)
    })
    it('403 para operador de outro evento', async () => {
      login(user(seed, { eventId: uuid() }))
      expect((await gate('POST', seed, { code: 'X' })).status).toBe(403)
    })
    it('404 para contratante de outra organização (não enxerga o evento)', async () => {
      login(user(seed, { role: 'CONTRATANTE', eventId: null, organizationId: uuid() }))
      expect((await gate('POST', seed, { code: 'X' })).status).toBe(404)
    })
    it('403 para requisição de origem não autorizada', async () => {
      process.env.APP_BASE_URL = BASE
      try {
        const t = await seedTicket(seed)
        expect((await gate('POST', seed, { code: t.code }, { origin: 'https://evil.test' })).status).toBe(403)
        expect(await checkins()).toBe(0)
      } finally { delete process.env.APP_BASE_URL }
    })
  })

  describe('validação do ingresso', () => {
    it('registra a entrada e devolve o nome do titular', async () => {
      const t = await seedTicket(seed, CPFS[0], 'Maria Souza')
      const res = await gate('POST', seed, { code: t.code, gateName: 'Portão A' })
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ ok: true, name: 'Maria Souza' })
      expect((await db().query('SELECT gate_name FROM ticket_checkins WHERE ticket_id=$1', [t.id])).rows[0].gate_name).toBe('Portão A')
    })
    it('aceita o código em minúsculas', async () => {
      const t = await seedTicket(seed)
      expect((await gate('POST', seed, { code: t.code.toLowerCase() })).status).toBe(200)
    })
    it('409 no segundo uso do mesmo ingresso', async () => {
      const t = await seedTicket(seed)
      await gate('POST', seed, { code: t.code })
      const second = await gate('POST', seed, { code: t.code })
      expect(second.status).toBe(409)
      expect(await checkins()).toBe(1)
    })
    it('404 para código inexistente e para ingresso de outro evento', async () => {
      expect((await gate('POST', seed, { code: 'ABCDEF0123456789ABCDEF0123456789' })).status).toBe(404)
      const other = await seedEvent()
      const foreign = await seedTicket(other)
      expect((await gate('POST', seed, { code: foreign.code })).status).toBe(404)
      expect(await checkins()).toBe(0)
    })
    it('400 sem código', async () => {
      expect((await gate('POST', seed, { code: '   ' })).status).toBe(400)
    })
    it('404 para ingresso reembolsado', async () => {
      const t = await seedTicket(seed)
      await db().query("UPDATE tickets SET status='refunded' WHERE id=$1", [t.id])
      expect((await gate('POST', seed, { code: t.code })).status).toBe(404)
    })
    it('409 quando o evento está encerrado', async () => {
      const t = await seedTicket(seed)
      await db().query("UPDATE events SET status='encerrado' WHERE id=$1", [seed.eventId])
      expect((await gate('POST', seed, { code: t.code })).status).toBe(409)
      expect(await checkins()).toBe(0)
    })
  })

  describe('QR Code assinado', () => {
    it('aceita código.assinatura válido, com prefixo TICKET: e dentro de URL ?validacao=', async () => {
      const a = await seedTicket(seed, CPFS[0]); const b = await seedTicket(seed, CPFS[1]); const c = await seedTicket(seed, CPFS[2])
      const sig = (code: string) => signTicketCode(code, seed.eventId)
      expect((await gate('POST', seed, { code: `${a.code}.${sig(a.code)}` })).status).toBe(200)
      expect((await gate('POST', seed, { code: `TICKET:${b.code}.${sig(b.code)}` })).status).toBe(200)
      expect((await gate('POST', seed, { code: `https://app.test/validar?validacao=${c.code}.${sig(c.code)}` })).status).toBe(200)
    })
    it('409 para assinatura adulterada ou de outro ingresso; nada é registrado', async () => {
      const a = await seedTicket(seed, CPFS[0]); const b = await seedTicket(seed, CPFS[1])
      expect((await gate('POST', seed, { code: `${a.code}.${'0'.repeat(64)}` })).status).toBe(409)
      expect((await gate('POST', seed, { code: `${a.code}.${signTicketCode(b.code, seed.eventId)}` })).status).toBe(409)
      expect(await checkins()).toBe(0)
    })
  })

  describe('concorrência', () => {
    it('vários leitores no mesmo ingresso ao mesmo tempo: exatamente um entra', async () => {
      const t = await seedTicket(seed)
      const results = await Promise.all(Array.from({ length: 6 }, () => gate('POST', seed, { code: t.code })))
      expect(results.filter((r) => r.status === 200)).toHaveLength(1)
      expect(results.filter((r) => r.status === 409)).toHaveLength(5)
      expect(await checkins()).toBe(1)
    })
  })

  describe('sincronização offline', () => {
    it('sincroniza o lote, preserva o horário original e reporta conflitos', async () => {
      const a = await seedTicket(seed, CPFS[0]); const b = await seedTicket(seed, CPFS[1]); const used = await seedTicket(seed, CPFS[2])
      await gate('POST', seed, { code: used.code })
      const res = await sync(seed, [
        { code: a.code, checkedAt: '2026-11-20T20:15:00.000Z', gateName: 'Portão B', deviceReference: 'tablet-1' },
        { code: b.code },
        { code: used.code },
        { code: a.code },
        { code: 'NAOEXISTE' },
        { code: '' },
      ])
      const out = await res.json()
      expect(res.status).toBe(200)
      expect(out.synced).toEqual([a.code, b.code])
      expect(out.conflicts).toEqual([
        { code: used.code, reason: 'already_checked_in' },
        { code: a.code, reason: 'already_checked_in' },
        { code: 'NAOEXISTE', reason: 'invalid_ticket' },
        { code: '', reason: 'missing_code' },
      ])
      const row = (await db().query('SELECT checked_in_at,device_reference FROM ticket_checkins WHERE ticket_id=$1', [a.id])).rows[0]
      expect(new Date(row.checked_in_at).toISOString()).toBe('2026-11-20T20:15:00.000Z')
      expect(row.device_reference).toBe('tablet-1')
    })
    it('400 para pacote inválido e 401/403 sem acesso', async () => {
      expect((await sync(seed, 'nada')).status).toBe(400)
      login(null); expect((await sync(seed, [])).status).toBe(401)
      login(user(seed, { permissions: [] })); expect((await sync(seed, [])).status).toBe(403)
    })
    it('não registra ingressos de outro evento', async () => {
      const other = await seedEvent(); const foreign = await seedTicket(other)
      const out = await (await sync(seed, [{ code: foreign.code }])).json()
      expect(out.synced).toEqual([])
      expect(out.conflicts).toEqual([{ code: foreign.code, reason: 'invalid_ticket' }])
    })
  })

  describe('troca de titularidade (PATCH)', () => {
    beforeEach(() => login(user(seed, { role: 'CONTRATANTE', eventId: null })))

    it('troca o titular antes do evento', async () => {
      const t = await seedTicket(seed, CPFS[0], 'Titular Antigo')
      const res = await gate('PATCH', seed, { ticketId: t.id, cpf: CPFS[1], fullName: 'Titular Novo' })
      expect(res.status).toBe(200)
      expect((await db().query('SELECT cpf FROM tickets WHERE id=$1', [t.id])).rows[0].cpf.trim()).toBe(CPFS[1])
    })
    it('403 para operador de portaria', async () => {
      login(user(seed))
      const t = await seedTicket(seed)
      expect((await gate('PATCH', seed, { ticketId: t.id, cpf: CPFS[1], fullName: 'X' })).status).toBe(403)
    })
    it('409 após o check-in, com CPF igual, com CPF que já tem ingresso e com evento já iniciado', async () => {
      const a = await seedTicket(seed, CPFS[0]); const b = await seedTicket(seed, CPFS[1])
      expect((await gate('PATCH', seed, { ticketId: a.id, cpf: CPFS[0], fullName: 'X' })).status).toBe(409)
      expect((await gate('PATCH', seed, { ticketId: a.id, cpf: CPFS[1], fullName: 'X' })).status).toBe(409)
      await db().query('INSERT INTO ticket_checkins(ticket_id) VALUES($1)', [b.id])
      expect((await gate('PATCH', seed, { ticketId: b.id, cpf: CPFS[3], fullName: 'X' })).status).toBe(409)
      await db().query("UPDATE events SET starts_at=now()-interval '1 hour' WHERE id=$1", [seed.eventId])
      expect((await gate('PATCH', seed, { ticketId: a.id, cpf: CPFS[3], fullName: 'X' })).status).toBe(409)
    })
    it('400 para CPF inválido', async () => {
      const t = await seedTicket(seed)
      expect((await gate('PATCH', seed, { ticketId: t.id, cpf: '11111111111', fullName: 'X' })).status).toBe(400)
    })
  })

  describe('consulta (GET)', () => {
    it('mascara o CPF e devolve contagem de emitidos e entradas', async () => {
      const a = await seedTicket(seed, CPFS[0], 'Ana'); await seedTicket(seed, CPFS[1], 'Beto')
      await gate('POST', seed, { code: a.code })
      const body = await (await gate('GET', seed)).json()
      expect(body.counts).toMatchObject({ issued: 2, checked_in: 1 })
      expect(body.tickets.every((t: { cpf: string }) => /^\*\*\*\.\*\*\*\.\*\*\*-\d{2}$/.test(t.cpf))).toBe(true)
    })
  })
})
