'use client'

export function TicketActions() {
  return (
    <nav className="ticket-actions" aria-label="Ações do ingresso">
      <a href="/" className="ticket-back"><strong>É Show</strong><small>Soluções em eventos e ingressos</small></a>
      <div className="ticket-action-buttons">
        <button type="button" onClick={() => window.print()}>Imprimir / salvar PDF</button>
        <button type="button" onClick={() => void navigator.share?.({ title: 'Meu ingresso', url: window.location.href })}>Compartilhar</button>
      </div>
    </nav>
  )
}
