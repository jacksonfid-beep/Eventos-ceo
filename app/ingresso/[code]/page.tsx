import QRCode from 'qrcode'
import { query } from '@/lib/db'
import { TicketActions } from '@/components/tickets/TicketActions'
import { signTicketCode } from '@/lib/ticket-security'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ code: string }> }

function maskCpf(cpf: string): string {
  return `***.***.***-${cpf.slice(-2)}`
}

export default async function TicketPage({ params }: Props) {
  const { code } = await params
  const result = await query<{
    code: string
    event_id: string
    status: string
    event_name: string
    event_logo_url: string | null
    brand_primary_color: string
    brand_secondary_color: string
    event_slug: string
    starts_at: Date
    venue_name: string
    venue_address: string | null
    lot_name: string
    full_name: string
    cpf: string
    checked_in_at: Date | null
    is_test: boolean
  }>(`SELECT t.public_code AS code,t.event_id,e.name AS event_name,e.logo_url AS event_logo_url,e.brand_primary_color,e.brand_secondary_color,t.status::text AS status,e.slug AS event_slug,e.starts_at,
      e.venue_name,e.venue_address,l.name AS lot_name,p.full_name,p.cpf::text,ci.checked_in_at,e.is_test
    FROM tickets t JOIN events e ON e.id=t.event_id JOIN ticket_lots l ON l.id=t.lot_id
    JOIN participants p ON p.id=t.participant_id LEFT JOIN ticket_checkins ci ON ci.ticket_id=t.id
    WHERE t.public_code=$1 LIMIT 1`, [code.trim().toUpperCase()])

  if (!result.rowCount) {
    return <main className="ticket-shell"><section className="ticket-message"><h1>Ingresso não encontrado</h1><p>Confira o link ou o código informado.</p></section></main>
  }

  const ticket = result.rows[0]
  const baseUrl = (process.env.APP_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
  const signedQr = `${ticket.code}.${signTicketCode(ticket.code, ticket.event_id)}`
  const ticketUrl = `${baseUrl}/ingresso/${encodeURIComponent(ticket.code)}?validacao=${encodeURIComponent(signedQr)}`
  const qrDataUrl = await QRCode.toDataURL(ticketUrl, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
  const invalid = ticket.status !== 'valid'
  const used = !!ticket.checked_in_at
  const statusLabel = invalid ? 'INGRESSO CANCELADO' : used ? 'INGRESSO JÁ UTILIZADO' : 'INGRESSO VÁLIDO'
  const testSuffix = ticket.is_test ? ' · EVENTO DE TESTE' : ''

  return (
    <main className="ticket-shell" style={{ "--ticket-primary": ticket.brand_primary_color || "#101b38", "--ticket-secondary": ticket.brand_secondary_color || "#4b2355" } as import("react").CSSProperties}>
      <TicketActions />
      <article className={`ticket-paper print-document ${invalid ? 'ticket-invalid' : ''}`}>
        <header className="ticket-header">
          <div className="ticket-title-block">{ticket.event_logo_url ? <img className="ticket-event-logo" src={ticket.event_logo_url} alt={`Logo de ${ticket.event_name}`} /> : <div className="ticket-event-logo ticket-event-logo-fallback" aria-hidden="true">{ticket.event_name.trim().charAt(0).toUpperCase()}</div>}<div><p className="ticket-eyebrow">E-TICKET NOMINAL</p><h1>{ticket.event_name}</h1><p className="ticket-status">{statusLabel}{testSuffix}</p></div></div>
          <div className="ticket-qr"><img src={qrDataUrl} alt="QR Code do ingresso" /><small>Apresente este QR Code na entrada</small></div>
        </header>
        <div className="ticket-grid">
          <div><span>DATA E HORÁRIO</span><strong>{new Date(ticket.starts_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'medium', timeStyle: 'short' })}</strong></div>
          <div><span>LOCAL</span><strong>{ticket.venue_name}</strong><small>{ticket.venue_address ?? ''}</small></div>
          <div><span>TITULAR</span><strong>{ticket.full_name}</strong><small>CPF {maskCpf(ticket.cpf)}</small></div>
          <div><span>LOTE</span><strong>{ticket.lot_name}</strong></div>
        </div>
        <div className="ticket-code"><span>CÓDIGO DE VALIDAÇÃO</span><strong>{ticket.code}</strong></div>
        <footer className="ticket-footer">
          <p>Ingresso nominal e válido somente para o evento indicado. Apresente este ingresso e um documento oficial com foto. A primeira validação do QR Code libera a entrada; cópias posteriores não serão aceitas.</p>
          {used && <p className="ticket-warning">Entrada registrada em {new Date(ticket.checked_in_at!).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p>}
          {invalid && <p className="ticket-warning">Este ingresso não está autorizado para entrada.</p>}
        </footer>
      </article>
    </main>
  )
}
