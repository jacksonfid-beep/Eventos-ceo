import { beforeEach, describe, expect, it } from 'vitest'
import { isClosedEventStatus, sameOriginOrError } from '../lib/authorization'
import { buildPaymentMethodsPreference } from '../lib/mercadopago-payment-methods'
import { brasiliaLocalDateTimeToIso, isoToBrasiliaLocalDateTime } from '../lib/horario-brasilia'
import { isValidCpf, isValidCnpj } from '../lib/validation'
import { createCustomerAccessToken, customerAccessTokenMatches } from '../lib/customer-access'
import { signTicketCode, verifyTicketCodeSignature } from '../lib/ticket-security'
import { deriveKey } from '../lib/derived-keys'
import { clientIp } from '../lib/client-ip'
import { createOfflinePackage, verifyOfflinePackage } from '../lib/offline-package'
import { defaultPermissions, isValidOrganizationDocument, normalizeOrganizationDocument } from '../lib/organization-access'

describe('validações de domínio', () => {
  it('valida CPFs conhecidos e rejeita sequências inválidas', () => {
    expect(isValidCpf('28400000080')).toBe(true)
    expect(isValidCpf('11111111111')).toBe(false)
    expect(isValidCpf('00000000000')).toBe(false)
  })

  it('valida CNPJ numérico e rejeita dígitos incorretos', () => {
    expect(isValidCnpj('04.252.011/0001-10')).toBe(true)
    expect(isValidCnpj('04252011000111')).toBe(false)
  })

  it('normaliza e valida documentos de organizações PF e PJ', () => {
    expect(normalizeOrganizationDocument('PF', '284.000.000-80')).toBe('28400000080')
    expect(normalizeOrganizationDocument('PJ', '04.252.011/0001-10')).toBe('04252011000110')
    expect(isValidOrganizationDocument('PF', '28400000080')).toBe(true)
    expect(isValidOrganizationDocument('PJ', '04252011000110')).toBe(true)
  })

  it('não dá permissões de plataforma ao contratante padrão', () => {
    expect(defaultPermissions('CONTRATANTE')).toContain('finance.organizer.view')
    expect(defaultPermissions('CONTRATANTE')).not.toContain('finance.platform.view')
    expect(defaultPermissions('PORTARIA_BAR')).toContain('gate.operate')
  })

  it('converte horário de Brasília com roundtrip estável', () => {
    const instant = brasiliaLocalDateTimeToIso('2026-11-19T10:00')
    expect(instant).toBe('2026-11-19T13:00:00.000Z')
    expect(isoToBrasiliaLocalDateTime(instant!)).toBe('2026-11-19T10:00')
    expect(brasiliaLocalDateTimeToIso('2026-02-30T10:00')).toBeNull()
  })
})

describe('preferências de pagamento', () => {
  const methods = [
    { payment_type_id: 'bank_transfer', status: 'active' },
    { payment_type_id: 'credit_card', status: 'active' },
    { payment_type_id: 'ticket', status: 'active' },
    { payment_type_id: 'account_money', status: 'active' },
  ]

  it('mantém somente Pix quando essa opção é solicitada', () => {
    expect(buildPaymentMethodsPreference(methods, 'pix')).toEqual({
      excluded_payment_types: [{ id: 'credit_card' }, { id: 'ticket' }],
    })
  })

  it('recusa a opção quando o tipo solicitado não está ativo', () => {
    expect(buildPaymentMethodsPreference([{ payment_type_id: 'credit_card', status: 'active' }], 'pix')).toBeNull()
  })
})

describe('status de evento para controle de acesso', () => {
  it('trata encerrado, finalizado e cancelado como estados fechados', () => {
    expect(isClosedEventStatus('encerrado')).toBe(true)
    expect(isClosedEventStatus('finished')).toBe(true)
    expect(isClosedEventStatus('cancelled')).toBe(true)
    expect(isClosedEventStatus('published')).toBe(false)
    expect(isClosedEventStatus(null)).toBe(false)
  })
})

describe('proteção de origem', () => {
  beforeEach(() => {
    process.env.APP_BASE_URL = 'https://eventos.exemplo.com'
  })

  it('aceita mesma origem e clientes sem Origin', () => {
    expect(sameOriginOrError(new Request('https://eventos.exemplo.com/api', { headers: { origin: 'https://eventos.exemplo.com' } }))).toBeNull()
    expect(sameOriginOrError(new Request('https://eventos.exemplo.com/api'))).toBeNull()
  })

  it('falha de forma segura quando APP_BASE_URL não está configurada', async () => {
    delete process.env.APP_BASE_URL
    const response = sameOriginOrError(new Request('https://eventos.exemplo.com/api', { headers: { origin: 'https://eventos.exemplo.com' } }))
    expect(response?.status).toBe(503)
    expect(await response?.json()).toMatchObject({ code: 'ORIGIN_CONFIGURATION_MISSING' })
  })

  it('bloqueia origem externa', async () => {
    const response = sameOriginOrError(new Request('https://eventos.exemplo.com/api', { headers: { origin: 'https://atacante.exemplo' } }))
    expect(response?.status).toBe(403)
    expect(await response?.json()).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' })
  })
})

describe('segurança dos ingressos públicos', () => {
  beforeEach(() => {
    process.env.AUTH_SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
  })

  it('não armazena nem valida o token do comprador em claro', () => {
    const access = createCustomerAccessToken()
    expect(access.token).not.toBe(access.hash)
    expect(customerAccessTokenMatches(access.token, access.hash)).toBe(true)
    expect(customerAccessTokenMatches(`${access.token}0`, access.hash)).toBe(false)
  })

  it('detecta alteração no QR Code assinado', () => {
    const signature = signTicketCode('ABC123', 'event-1')
    expect(verifyTicketCodeSignature('ABC123', 'event-1', signature)).toBe(true)
    expect(verifyTicketCodeSignature('ABC124', 'event-1', signature)).toBe(false)
    expect(verifyTicketCodeSignature('ABC123', 'event-2', signature)).toBe(false)
  })

  it('detecta alteração no pacote offline', () => {
    const pack = createOfflinePackage({ version: 1, eventId: 'event-1', eventName: 'Evento', startsAt: new Date().toISOString(), venueName: 'Local', generatedAt: new Date().toISOString(), validUntil: new Date(Date.now() + 3600000).toISOString(), tickets: [] })
    expect(verifyOfflinePackage(pack)).toBe(true)
    expect(verifyOfflinePackage({ ...pack, eventName: 'Evento adulterado' })).toBe(false)
  })
})

describe('chaves derivadas por finalidade', () => {
  beforeEach(() => {
    process.env.AUTH_SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
    delete process.env.TICKET_SIGNING_SECRET
    delete process.env.RATE_LIMIT_SECRET
  })

  it('gera chaves distintas e estáveis para cada finalidade', () => {
    const ticket = deriveKey('ticket-signing')
    const limit = deriveKey('rate-limit')
    expect(ticket.equals(limit)).toBe(false)
    expect(ticket.equals(deriveKey('ticket-signing'))).toBe(true)
    expect(ticket.equals(Buffer.from(process.env.AUTH_SESSION_SECRET!))).toBe(false)
  })

  it('prioriza a variável dedicada e recusa valor curto', () => {
    process.env.TICKET_SIGNING_SECRET = 'x'.repeat(40)
    expect(deriveKey('ticket-signing').toString()).toBe('x'.repeat(40))
    process.env.TICKET_SIGNING_SECRET = 'curto'
    expect(() => deriveKey('ticket-signing')).toThrow()
  })

  it('trocar AUTH_SESSION_SECRET não muda a chave dedicada do ingresso', () => {
    process.env.TICKET_SIGNING_SECRET = 'y'.repeat(40)
    const before = signTicketCode('ABC123', 'evt')
    process.env.AUTH_SESSION_SECRET = 'outro-segredo-de-teste-com-mais-de-32-caracteres'
    expect(signTicketCode('ABC123', 'evt')).toBe(before)
  })
})

describe('IP do cliente atrás de proxy', () => {
  const req = (xff?: string, real?: string) => new Request('https://x.test', { headers: { ...(xff ? { 'x-forwarded-for': xff } : {}), ...(real ? { 'x-real-ip': real } : {}) } })
  beforeEach(() => { delete process.env.TRUSTED_PROXY_HOPS })

  it('ignora entradas forjadas à esquerda e usa a do proxy confiável', () => {
    expect(clientIp(req('6.6.6.6, 203.0.113.9'))).toBe('203.0.113.9')
    expect(clientIp(req('203.0.113.9'))).toBe('203.0.113.9')
  })

  it('respeita TRUSTED_PROXY_HOPS e cai para x-real-ip/unknown', () => {
    process.env.TRUSTED_PROXY_HOPS = '2'
    expect(clientIp(req('6.6.6.6, 203.0.113.9, 10.0.0.1'))).toBe('203.0.113.9')
    expect(clientIp(req(undefined, '198.51.100.7'))).toBe('198.51.100.7')
    expect(clientIp(req())).toBe('unknown')
  })
})
