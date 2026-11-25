'use client'

import { useEffect, useRef, useState } from 'react'
import type {
  BuyerInput,
  CampaignSettings,
  DemoState,
  DemoTicket,
  EventData,
  LogEntry,
  Participant,
  PurchaseInput,
  PurchaseResult,
} from '@/types/eventos'

export const STORAGE_KEY = 'ceo-ia-eventos-demo-v1'

const initialEvents: EventData[] = [
  {
    id: 1,
    name: 'Noite Eletrônica & Sunset Club',
    kind: 'Casa de eventos',
    logoUrl: '/event-logos/sunset-club.svg',
    date: '18 OUT, 2026 · 22:00',
    place: 'Casa Aurora · São Paulo, SP',
    capacity: 1500,
    sold: 342,
    price: 89,
    lot: 'Pista · Lote 1',
    color: 'from-amber-500/25 to-orange-950/30',
    salesCutoffAt: '2026-11-18T21:00:00.000Z',
    barModuleEnabled: true,
    status: 'published',
    lots: [{ id: 'sunset-pista-1', name: 'Pista · Lote 1', price: 89, capacity: 1500, sold: 342 }],
  },
  {
    id: 2,
    name: 'ExpoNegócios & Congresso Tech 2026',
    kind: 'Feira / Congresso',
    logoUrl: '/event-logos/expo-tech.svg',
    date: '12 NOV, 2026 · 09:00',
    place: 'Distrito Anhembi · São Paulo, SP',
    capacity: 5000,
    sold: 1185,
    price: 249,
    lot: 'Passaporte Congresso',
    color: 'from-emerald-500/20 to-teal-950/30',
    salesCutoffAt: '2026-11-20T21:00:00.000Z',
    barModuleEnabled: false,
    status: 'published',
    lots: [{ id: 'expo-passaporte-1', name: 'Passaporte Congresso', price: 249, capacity: 5000, sold: 1185 }],
  },
]

// CPFs inteiramente sintéticos, válidos apenas para a demonstração.
const seedPeople: Participant[] = [
  { name: 'Mariana Costa', cpf: '28400000080', phone: '+55 11 99842-7610', email: 'mariana.costa@email.com', consent: true, events: ['Noite Eletrônica & Sunset Club', 'ExpoNegócios & Congresso Tech 2026'], checkins: 0, spent: 338 },
  { name: 'Rafael Mendes', cpf: '39100000027', phone: '+55 11 98751-2098', email: 'rafael.m@email.com', consent: true, events: ['Noite Eletrônica & Sunset Club'], checkins: 1, spent: 89 },
  { name: 'Camila Oliveira', cpf: '05700000091', phone: '+55 21 99234-1087', email: 'camila.o@email.com', consent: true, events: ['ExpoNegócios & Congresso Tech 2026'], checkins: 0, spent: 249 },
  { name: 'Lucas Ferreira', cpf: '16800000043', phone: '+55 11 97654-8832', email: 'lucasf@email.com', consent: false, events: ['Noite Eletrônica & Sunset Club'], checkins: 0, spent: 178 },
  { name: 'Beatriz Santos', cpf: '43200000058', phone: '+55 31 99122-7845', email: 'bia.santos@email.com', consent: true, events: ['ExpoNegócios & Congresso Tech 2026'], checkins: 1, spent: 249 },
  { name: 'Pedro Almeida', cpf: '60300000049', phone: '+55 11 99581-3321', email: 'pedro.a@email.com', consent: true, events: ['Noite Eletrônica & Sunset Club', 'ExpoNegócios & Congresso Tech 2026'], checkins: 1, spent: 427 },
  { name: 'Isabela Rocha', cpf: '71500000027', phone: '+55 41 98831-5602', email: 'isabela.r@email.com', consent: false, events: ['Noite Eletrônica & Sunset Club'], checkins: 0, spent: 89 },
  { name: 'Thiago Nunes', cpf: '82900000068', phone: '+55 11 98417-9026', email: 'thiago.n@email.com', consent: true, events: ['ExpoNegócios & Congresso Tech 2026'], checkins: 1, spent: 249 },
]

const seedCheckins: Record<string, string> = {
  '39100000027-1': '21:42',
  '43200000058-2': '09:16',
  '60300000049-1': '22:18',
  '82900000068-2': '10:04',
}

const initialLogs: LogEntry[] = [
  { type: 'pedido.pago', title: 'Pagamento confirmado', detail: 'Pedido #EVT-2084 · Pix aprovado', time: 'há 2 min', color: 'emerald' },
  { type: 'ingresso.emitido', title: 'Ingressos emitidos', detail: '2 vouchers nominais · Sunset Club', time: 'há 2 min', color: 'amber' },
  { type: 'checkin.realizado', title: 'Check-in realizado', detail: 'Mariana Costa · Portaria principal', time: 'há 18 min', color: 'emerald' },
]

function makeSeedTickets(): DemoTicket[] {
  const tickets: DemoTicket[] = []
  seedPeople.forEach((person) => {
    person.events.forEach((eventName) => {
      const event = initialEvents.find((item) => item.name === eventName)
      if (!event) return
      const checkedInAt = seedCheckins[`${person.cpf}-${event.id}`] ?? null
      tickets.push({
        id: `seed-${event.id}-${person.cpf}`,
        eventId: event.id,
        lotId: event.lots[0].id,
        cpf: person.cpf,
        code: `CEO-DEMO-${event.id}-${person.cpf.slice(-4)}`,
        issuedAt: '2026-11-15T12:00:00.000Z',
        checkedInAt,
      })
    })
  })
  return tickets
}

export function createInitialState(): DemoState {
  return {
    events: initialEvents.map((event) => ({ ...event, lots: event.lots.map((lot) => ({ ...lot })) })),
    people: seedPeople.map((person) => ({ ...person, events: [...person.events] })),
    tickets: makeSeedTickets(),
    logs: initialLogs.map((log) => ({ ...log })),
    campaign: {
      eventId: 1,
      segment: 'Todos com aceite LGPD',
      message: 'Olá, {nome}! Você está convidado para {evento}. Garanta seu ingresso: {link}',
    },
  }
}

export function normalizeCpf(value: string): string {
  return value.replace(/\D/g, '')
}

export function isValidCpf(value: string): boolean {
  const cpf = normalizeCpf(value)
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false

  const digit = (length: number) => {
    const sum = cpf.slice(0, length).split('').reduce((total, char, index) => {
      return total + Number(char) * (length + 1 - index)
    }, 0)
    const remainder = (sum * 10) % 11
    return remainder === 10 ? 0 : remainder
  }
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

export function cpfError(value: string): string | null {
  const cpf = normalizeCpf(value)
  if (!cpf) return 'Informe o CPF deste ingresso.'
  if (cpf.length !== 11) return 'O CPF deve conter 11 dígitos.'
  if (!isValidCpf(cpf)) return 'CPF inválido. Confira os dígitos verificadores.'
  return null
}

export function maskCpf(value: string): string {
  const cpf = normalizeCpf(value)
  if (cpf.length !== 11) return value
  return `${cpf.slice(0, 3)}.***.***-${cpf.slice(-2)}`
}

export function formatCpf(value: string): string {
  const cpf = normalizeCpf(value)
  if (cpf.length !== 11) return value
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`
}

export function availableLotStock(event: EventData, lotId: string): number {
  const lot = event.lots.find((item) => item.id === lotId)
  if (!lot) return 0
  return Math.max(0, Math.min(lot.capacity - lot.sold, event.capacity - event.sold))
}

function makeId(prefix: string): string {
  const randomId = globalThis.crypto?.randomUUID?.()
  return `${prefix}-${randomId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`
}

function currentTime(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

function addLog(state: DemoState, log: LogEntry): LogEntry[] {
  return [log, ...state.logs].slice(0, 100)
}

export function applyPurchase(state: DemoState, input: PurchaseInput): PurchaseResult {
  const event = state.events.find((item) => item.id === input.eventId)
  if (!event) return { ok: false, error: 'Este evento não está mais disponível.' }
  if (event.status === 'encerrado' || (event.salesCutoffAt && Date.now() > Date.parse(event.salesCutoffAt))) {
    return { ok: false, error: 'VENDAS_ENCERRADAS · As vendas online deste evento foram encerradas.' }
  }
  const lot = event.lots.find((item) => item.id === input.lotId)
  if (!lot) return { ok: false, error: 'O lote selecionado não está mais disponível.' }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 8) {
    return { ok: false, error: 'A quantidade deve estar entre 1 e 8 ingressos.' }
  }
  if (input.quantity > availableLotStock(event, input.lotId)) {
    return { ok: false, error: 'Estoque insuficiente neste lote. Atualize a quantidade e tente novamente.' }
  }
  if (!input.consent) return { ok: false, error: 'O aceite da política de privacidade é obrigatório para concluir a compra.' }
  if (input.buyers.length !== input.quantity) return { ok: false, error: 'Preencha os dados individuais de todos os ingressos.' }

  const buyers: BuyerInput[] = input.buyers.map((buyer) => ({ ...buyer, cpf: normalizeCpf(buyer.cpf) }))
  for (let index = 0; index < buyers.length; index += 1) {
    const buyer = buyers[index]
    if (!buyer.name.trim()) return { ok: false, error: `Informe o nome completo do titular do ingresso ${index + 1}.` }
    const error = cpfError(buyer.cpf)
    if (error) return { ok: false, error: `Ingresso ${index + 1}: ${error}` }
  }

  const cpfs = buyers.map((buyer) => buyer.cpf)
  if (new Set(cpfs).size !== cpfs.length) {
    return { ok: false, error: 'Cada ingresso precisa de um CPF próprio. Há CPFs repetidos neste pedido.' }
  }
  if (cpfs.some((cpf) => state.tickets.some((ticket) => ticket.eventId === event.id && ticket.cpf === cpf))) {
    return { ok: false, error: 'Um ou mais CPFs já possuem ingresso para este evento.' }
  }

  const orderId = makeId('CEO')
  const issuedAt = new Date().toISOString()
  const tickets = buyers.map((buyer, index): DemoTicket => ({
    id: makeId('ticket'),
    eventId: event.id,
    lotId: lot.id,
    cpf: buyer.cpf,
    code: `${orderId}-${String(index + 1).padStart(2, '0')}`.toUpperCase(),
    issuedAt,
    checkedInAt: null,
  }))

  let people = [...state.people]
  buyers.forEach((buyer) => {
    const index = people.findIndex((person) => normalizeCpf(person.cpf) === buyer.cpf)
    if (index >= 0) {
      const person = people[index]
      people[index] = {
        ...person,
        name: buyer.name.trim(),
        phone: buyer.phone.trim() || person.phone,
        email: buyer.email.trim() || person.email,
        consent: person.consent || input.consent,
        events: [...new Set([...person.events, event.name])],
        spent: person.spent + lot.price,
      }
    } else {
      people.push({
        name: buyer.name.trim(),
        cpf: buyer.cpf,
        phone: buyer.phone.trim() || '—',
        email: buyer.email.trim() || '—',
        consent: input.consent,
        events: [event.name],
        checkins: 0,
        spent: lot.price,
      })
    }
  })

  const updatedEvents = state.events.map((item) => item.id !== event.id ? item : {
    ...item,
    sold: item.sold + input.quantity,
    lots: item.lots.map((itemLot) => itemLot.id === lot.id
      ? { ...itemLot, sold: itemLot.sold + input.quantity }
      : itemLot),
  })
  const firstParticipant = people.find((person) => normalizeCpf(person.cpf) === buyers[0].cpf)!
  const nextState: DemoState = {
    ...state,
    events: updatedEvents,
    people,
    tickets: [...state.tickets, ...tickets],
    logs: addLog(state, {
      type: 'pedido.pago',
      title: 'Pagamento confirmado',
      detail: `Pedido ${orderId} · ${input.payment} aprovado · ${input.quantity} ingresso(s)`,
      time: 'agora',
      color: 'emerald',
    }),
  }
  nextState.logs = addLog(nextState, {
    type: 'ingresso.emitido',
    title: 'Ingressos nominais emitidos',
    detail: `${input.quantity} voucher(s) · ${event.name}`,
    time: 'agora',
    color: 'amber',
  })

  return { ok: true, state: nextState, tickets, firstParticipant }
}

export type CheckinResult = { ok: true } | { ok: false; error: string }

export function checkInTicket(state: DemoState, ticketId: string): { state: DemoState; result: CheckinResult } {
  const ticket = state.tickets.find((item) => item.id === ticketId)
  if (!ticket) return { state, result: { ok: false, error: 'Ingresso não encontrado.' } }
  if (ticket.checkedInAt) return { state, result: { ok: false, error: `Entrada já utilizada às ${ticket.checkedInAt}.` } }
  const time = currentTime()
  const person = state.people.find((item) => normalizeCpf(item.cpf) === ticket.cpf)
  const event = state.events.find((item) => item.id === ticket.eventId)
  const nextState = {
    ...state,
    tickets: state.tickets.map((item) => item.id === ticketId ? { ...item, checkedInAt: time } : item),
    people: state.people.map((item) => normalizeCpf(item.cpf) === ticket.cpf
      ? { ...item, checkins: item.checkins + 1 }
      : item),
  }
  nextState.logs = addLog(nextState, {
    type: 'checkin.realizado',
    title: 'Entrada liberada',
    detail: `${person?.name ?? 'Participante'} · ${event?.name ?? 'Evento'}`,
    time: 'agora',
    color: 'emerald',
  })
  return { state: nextState, result: { ok: true } }
}

export function changeParticipantCpf(state: DemoState, currentCpf: string, newCpfValue: string): { state: DemoState; error?: string } {
  const current = normalizeCpf(currentCpf)
  const nextCpf = normalizeCpf(newCpfValue)
  const error = cpfError(nextCpf)
  if (error) return { state, error }
  if (nextCpf === current) return { state }
  const currentTicketEvents = new Set(state.tickets.filter((ticket) => ticket.cpf === current).map((ticket) => ticket.eventId))
  if (state.tickets.some((ticket) => ticket.cpf === nextCpf && currentTicketEvents.has(ticket.eventId))) {
    return { state, error: 'O novo CPF já tem ingresso para este evento.' }
  }
  const nextState: DemoState = {
    ...state,
    people: state.people.map((person) => normalizeCpf(person.cpf) === current ? { ...person, cpf: nextCpf } : person),
    tickets: state.tickets.map((ticket) => ticket.cpf === current ? { ...ticket, cpf: nextCpf } : ticket),
  }
  return { state: nextState }
}

function isDemoState(value: unknown): value is DemoState {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<DemoState>
  return Array.isArray(candidate.events) && Array.isArray(candidate.people)
    && Array.isArray(candidate.tickets) && Array.isArray(candidate.logs)
    && !!candidate.campaign && typeof candidate.campaign === 'object'
}

export interface DemoStore {
  state: DemoState
  hydrated: boolean
  purchase: (input: PurchaseInput) => Promise<PurchaseResult>
  checkIn: (ticketId: string) => Promise<CheckinResult>
  updateCpf: (currentCpf: string, newCpf: string) => string | null
  appendLog: (log: LogEntry) => void
  updateCampaign: (campaign: Partial<CampaignSettings>) => void
  resetDemo: () => void
}

export function useDemoStore(): DemoStore {
  const [state, setState] = useState<DemoState>(createInitialState)
  const [hydrated, setHydrated] = useState(false)
  const stateRef = useRef(state)

  const commit = (next: DemoState) => {
    stateRef.current = next
    setState(next)
  }

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (isDemoState(parsed)) commit(parsed)
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY)
    }
    setHydrated(true)

    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const parsed: unknown = JSON.parse(event.newValue)
        if (isDemoState(parsed)) commit(parsed)
      } catch {
        // Uma gravação externa malformada não substitui o estado atual.
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
    // O carregamento deve ocorrer uma única vez ao montar a aplicação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // A demo continua funcional em sessões sem armazenamento disponível.
    }
  }, [state, hydrated])

  const purchase = (input: PurchaseInput): Promise<PurchaseResult> => {
    const applyAgainstLatestState = (): PurchaseResult => {
      let latestState = stateRef.current
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw) {
          const parsed: unknown = JSON.parse(raw)
          if (isDemoState(parsed)) latestState = parsed
        }
      } catch {
        // Usa o estado em memória quando o navegador bloqueia o armazenamento.
      }
      const result = applyPurchase(latestState, input)
      if (result.ok) {
        stateRef.current = result.state
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(result.state))
        } catch {
          // A compra simulada continua válida durante esta sessão.
        }
        setState(result.state)
      } else if (latestState !== stateRef.current) {
        commit(latestState)
      }
      return result
    }

    if (typeof navigator !== 'undefined' && 'locks' in navigator) {
      return navigator.locks.request('ceo-ia-eventos-stock', applyAgainstLatestState)
    }
    return Promise.resolve(applyAgainstLatestState())
  }

  const checkIn = (ticketId: string): Promise<CheckinResult> => {
    const applyAgainstLatestState = (): CheckinResult => {
      let latestState = stateRef.current
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw) {
          const parsed: unknown = JSON.parse(raw)
          if (isDemoState(parsed)) latestState = parsed
        }
      } catch {
        // Usa o estado em memória quando o navegador bloqueia o armazenamento.
      }
      const outcome = checkInTicket(latestState, ticketId)
      if (outcome.result.ok) {
        stateRef.current = outcome.state
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(outcome.state))
        } catch {
          // O bloqueio em memória continua ativo durante esta sessão.
        }
        setState(outcome.state)
      } else if (latestState !== stateRef.current) {
        commit(latestState)
      }
      return outcome.result
    }

    if (typeof navigator !== 'undefined' && 'locks' in navigator) {
      return navigator.locks.request('ceo-ia-eventos-checkin', applyAgainstLatestState)
    }
    return Promise.resolve(applyAgainstLatestState())
  }

  const updateCpf = (currentCpf: string, newCpf: string): string | null => {
    const outcome = changeParticipantCpf(stateRef.current, currentCpf, newCpf)
    if (outcome.error) return outcome.error
    commit(outcome.state)
    return null
  }

  const appendLog = (log: LogEntry) => commit({
    ...stateRef.current,
    logs: addLog(stateRef.current, log),
  })

  const updateCampaign = (campaign: Partial<CampaignSettings>) => commit({
    ...stateRef.current,
    campaign: { ...stateRef.current.campaign, ...campaign },
  })

  const resetDemo = () => {
    const initial = createInitialState()
    window.localStorage.removeItem(STORAGE_KEY)
    commit(initial)
  }

  return { state, hydrated, purchase, checkIn, updateCpf, appendLog, updateCampaign, resetDemo }
}
