export type RequestedCheckoutMethod = 'pix' | 'credit_card'

export interface MercadoPagoPaymentMethod {
  payment_type_id?: unknown
  status?: unknown
}

/**
 * Checkout Pro aceita payment_methods.excluded_payment_types. Como a lista de
 * tipos disponíveis varia por conta, partimos dos tipos ativos retornados pela
 * API do próprio vendedor. `account_money` é uma exceção da plataforma: a
 * documentação do Mercado Pago informa que o saldo em conta não pode ser excluído.
 */
export function buildPaymentMethodsPreference(
  methods: readonly MercadoPagoPaymentMethod[],
  requestedMethod: RequestedCheckoutMethod,
): { excluded_payment_types: { id: string }[] } | null {
  const wantedType = requestedMethod === 'pix' ? 'bank_transfer' : 'credit_card'
  const activeTypes = new Set<string>()

  for (const method of methods) {
    if (method.status !== 'active' || typeof method.payment_type_id !== 'string') continue
    const id = method.payment_type_id.trim()
    if (id) activeTypes.add(id)
  }

  if (!activeTypes.has(wantedType)) return null

  return {
    excluded_payment_types: [...activeTypes]
      .filter((id) => id !== wantedType && id !== 'account_money')
      .sort()
      .map((id) => ({ id })),
  }
}
