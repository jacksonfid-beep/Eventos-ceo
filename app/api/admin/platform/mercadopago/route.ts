import { getSession } from '@/lib/session'
import { query } from '@/lib/db'
import { jsonError, sameOriginOrError } from '@/lib/authorization'
import { encryptMercadoPagoToken, tokenKeyId } from '@/lib/mp-tokens'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getSession()
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin.', user ? 403 : 401)
  try {
    const stored = await query<{ client_id: string }>('SELECT client_id FROM platform_mp_credentials WHERE singleton=TRUE')
    return Response.json({ configured: stored.rowCount === 1 || !!process.env.MP_PLATFORM_ACCESS_TOKEN, clientId: stored.rows[0]?.client_id ?? process.env.MP_CLIENT_ID ?? '', tokenSaved: stored.rowCount === 1 || !!process.env.MP_PLATFORM_ACCESS_TOKEN })
  } catch (error) {
    return jsonError('Configuração Mercado Pago indisponível.', 503)
  }
}

export async function PUT(request: Request) {
  const originError = sameOriginOrError(request)
  if (originError) return originError
  const user = await getSession()
  if (!user || user.role !== 'SUPER_ADMIN') return jsonError('Apenas Super Admin.', user ? 403 : 401)
  try {
    const body = await request.json() as { clientId?: string; accessToken?: string }
    const clientId = body.clientId?.trim() ?? ''
    const accessToken = body.accessToken?.trim() ?? ''
    if (!clientId || clientId.length > 120 || !accessToken || accessToken.length > 4096) return jsonError('Informe Client ID e Access Token válidos.', 400)
    const encrypted = encryptMercadoPagoToken(accessToken)
    await query(`INSERT INTO platform_mp_credentials(singleton,client_id,access_token_ciphertext,encryption_key_id)
      VALUES(TRUE,$1,$2,$3) ON CONFLICT(singleton) DO UPDATE SET client_id=EXCLUDED.client_id,
      access_token_ciphertext=EXCLUDED.access_token_ciphertext,encryption_key_id=EXCLUDED.encryption_key_id,updated_at=now()`, [clientId, encrypted, tokenKeyId()])
    return Response.json({ ok: true, tokenSaved: true, clientId })
  } catch (error) {
    console.error('Erro ao salvar conta plataforma MP:', error instanceof Error ? error.message : 'erro interno')
    return jsonError(error instanceof Error && error.message.includes('MP_TOKEN_ENCRYPTION_KEY') ? error.message : 'Não foi possível salvar as credenciais.', 503)
  }
}
