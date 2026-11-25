export type Tab =
  | 'Visão geral'
  | 'Vitrine & checkout'
  | 'Portaria'
  | 'CRM'
  | 'Convites & integrações'
  | 'Configuração & acesso'
  | 'Operação de eventos'

export type PaymentMethod = 'Pix' | 'Cartão de crédito'
export type ModalName = 'checkout' | 'ticket' | 'detail' | 'transfer' | 'report' | null
export type LogColor = 'emerald' | 'amber'

export interface TicketLot {
  id: string
  name: string
  price: number
  capacity: number
  sold: number
}

export interface EventData {
  id: number
  name: string
  kind: string
  logoUrl?: string | null
  date: string
  place: string
  capacity: number
  sold: number
  price: number
  lot: string
  color: string
  lots: TicketLot[]
  salesCutoffAt?: string | null
  expiresAt?: string | null
  finalReportGeneratedAt?: string | null
  barModuleEnabled?: boolean
  status?: 'draft' | 'published' | 'encerrado' | 'cancelled' | 'finished'
}

/** CPF armazenado apenas como os 11 dígitos; a interface o mascara. */
export interface Participant {
  name: string
  cpf: string
  phone: string
  email: string
  consent: boolean
  events: string[]
  checkins: number
  spent: number
}

export interface DemoTicket {
  id: string
  eventId: number
  lotId: string
  cpf: string
  code: string
  issuedAt: string
  checkedInAt: string | null
}

export interface LogEntry {
  type: string
  title: string
  detail: string
  time: string
  color: LogColor
}

export interface CampaignSettings {
  eventId: number
  segment: string
  message: string
}

export interface DemoState {
  events: EventData[]
  people: Participant[]
  tickets: DemoTicket[]
  logs: LogEntry[]
  campaign: CampaignSettings
}

export interface BuyerInput {
  name: string
  cpf: string
  phone: string
  email: string
}

export interface PurchaseInput {
  eventId: number
  lotId: string
  quantity: number
  buyers: BuyerInput[]
  payment: PaymentMethod
  consent: boolean
}

export interface PurchaseSuccess {
  ok: true
  state: DemoState
  tickets: DemoTicket[]
  firstParticipant: Participant
}

export interface PurchaseFailure {
  ok: false
  error: string
}

export type PurchaseResult = PurchaseSuccess | PurchaseFailure
