import { describe, expect, it } from 'vitest'
import { maskCnpj, maskCpf, normalizeLogoUrl, slugify } from '@/components/admin/CreateEventForm'
import { isValidCnpj, isValidCpf } from '@/lib/validation'

describe('formulário de criação de evento', () => {
  it('aplica máscara de CPF e CNPJ', () => {
    expect(maskCpf('06608121938')).toBe('066.081.219-38')
    expect(maskCpf('0660')).toBe('066.0')
    expect(maskCnpj('52864200000196')).toBe('52.864.200/0001-96')
    expect(maskCnpj('5286')).toBe('52.86')
  })

  it('reconhece o documento dos prints como CPF válido, não CNPJ', () => {
    expect(isValidCpf('066.081.219-38')).toBe(true)
    expect(isValidCnpj('066.081.219-38')).toBe(false)
    expect(isValidCnpj('52.864.200/0001-96')).toBe(true)
  })

  it('corrige a URL da logo', () => {
    expect(normalizeLogoUrl('')).toBe('')
    expect(normalizeLogoUrl('  /event-logos/a.svg ')).toBe('/event-logos/a.svg')
    expect(normalizeLogoUrl('http://site.com/logo.png')).toBe('https://site.com/logo.png')
    expect(normalizeLogoUrl('ceo-ia-eventos.netlify.app/evento/victorlou')).toBe('https://ceo-ia-eventos.netlify.app/evento/victorlou')
  })

  it('gera slug sem acento', () => {
    expect(slugify('Festa de São João 2026!')).toBe('festa-de-sao-joao-2026')
  })
})

describe('evento de teste', () => {
  it('gera CPFs aleatórios sempre válidos', async () => {
    const { generateTestCpf } = await import('@/lib/validation')
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const cpf = generateTestCpf()
      expect(cpf).toMatch(/^\d{11}$/)
      expect(isValidCpf(cpf)).toBe(true)
      seen.add(cpf)
    }
    expect(seen.size).toBeGreaterThan(150)
  })

  it('gerador não produz sequências repetidas mesmo com sorteio fixo', async () => {
    const { generateTestCpf } = await import('@/lib/validation')
    let calls = 0
    const cpf = generateTestCpf(() => (calls++ < 9 ? 0.5 : 0.1))
    expect(isValidCpf(cpf)).toBe(true)
    expect(/^(\d)\1{10}$/.test(cpf)).toBe(false)
  })
})
