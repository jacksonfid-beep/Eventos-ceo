/**
 * IP do cliente atrás de proxy reverso.
 *
 * X-Forwarded-For é controlado pelo cliente: a ENTRADA MAIS À ESQUERDA pode ser
 * forjada. Cada proxy confiável acrescenta o IP que viu à DIREITA, então o IP
 * confiável é contado a partir da direita. TRUSTED_PROXY_HOPS = nº de proxies
 * confiáveis entre a internet e o app (padrão 1: um único proxy/CDN).
 * Se o proxy sobrescreve o header, só há uma entrada e o resultado é o mesmo.
 */
export function clientIp(request: Request): string {
  const hops = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? '1', 10) || 1)
  const parts = (request.headers.get('x-forwarded-for') ?? '').split(',').map((part) => part.trim()).filter(Boolean)
  const fromChain = parts.length >= hops ? parts[parts.length - hops] : parts[0]
  return fromChain || request.headers.get('x-real-ip')?.trim() || 'unknown'
}
