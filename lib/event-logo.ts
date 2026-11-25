export type EventLogoValue = string | null | false

/**
 * Permite URL HTTPS ou caminho público local da aplicação; rejeita protocolos
 * executáveis, URLs relativas ambíguas, caminhos de rede e traversal.
 */
export function parseEventLogo(value: unknown): EventLogoValue {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return false
  const input = value.trim()
  if (!input || input.length > 1000) return false

  if (input.startsWith('/')) {
    if (input.startsWith('//') || input.includes('\\') || input.split('/').includes('..')) return false
    return input
  }

  try {
    const url = new URL(input)
    if (url.protocol !== 'https:' || !url.hostname) return false
    return url.toString()
  } catch {
    return false
  }
}
