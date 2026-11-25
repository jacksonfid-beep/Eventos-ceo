export function normalizeCpf(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : ''
}

export function isValidCpf(value: unknown): boolean {
  const cpf = normalizeCpf(value)
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false
  const digit = (length: number) => {
    const sum = cpf.slice(0, length).split('').reduce((total, char, index) => total + Number(char) * (length + 1 - index), 0)
    const remainder = (sum * 10) % 11
    return remainder === 10 ? 0 : remainder
  }
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

export function normalizeCnpj(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
}

// Receita Federal: posições alfanuméricas usam valor ASCII - 48 e DV módulo 11.
export function isValidCnpj(value: unknown): boolean {
  const cnpj = normalizeCnpj(value)
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^([A-Z0-9])\1{11}[0-9]{2}$/.test(cnpj)) return false
  const checkDigit = (base: string) => {
    const weights = [2, 3, 4, 5, 6, 7, 8, 9]
    const sum = [...base].reduce((total, char, index) => total + (char.charCodeAt(0) - 48) * weights[(base.length - 1 - index) % 8], 0)
    const remainder = sum % 11
    return remainder < 2 ? 0 : 11 - remainder
  }
  return checkDigit(cnpj.slice(0, 12)) === Number(cnpj[12]) && checkDigit(cnpj.slice(0, 13)) === Number(cnpj[13])
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
