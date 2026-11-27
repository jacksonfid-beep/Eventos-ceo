'use client'

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { Beer, Building2, CalendarClock, CircleAlert, FlaskConical, Loader2, Plus, Ticket, Wallet } from 'lucide-react'
import { isValidCnpj, isValidCpf, normalizeCnpj, normalizeCpf } from '@/lib/validation'

export type CreateEventValues = {
  organizationName: string
  organizationPersonType: 'PF' | 'PJ'
  organizationDocument: string
  name: string
  slug: string
  category: string
  logoUrl: string
  startsAt: string
  venueName: string
  capacity: string
  price: string
  lotName: string
  salesCutoffAt: string
  expiresAt: string
  platformFeePercent: string
  contractorCnpj: string
  barModuleEnabled: boolean
  isTest: boolean
}

type Props = {
  values: CreateEventValues
  update: <K extends keyof CreateEventValues>(key: K, value: CreateEventValues[K]) => void
  saving: boolean
  loading: boolean
  onSubmit: (payload: CreateEventValues) => void
}

type FieldError = { message: string; fix?: { label: string; run: () => void } }

/* ---------- helpers ---------- */

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function maskCpf(value: string) {
  const d = normalizeCpf(value).slice(0, 11)
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
}

export function maskCnpj(value: string) {
  const d = normalizeCnpj(value).slice(0, 14)
  return d
    .replace(/^([A-Z0-9]{2})([A-Z0-9])/, '$1.$2')
    .replace(/^([A-Z0-9]{2})\.([A-Z0-9]{3})([A-Z0-9])/, '$1.$2.$3')
    .replace(/\.([A-Z0-9]{3})([A-Z0-9])/, '.$1/$2')
    .replace(/([A-Z0-9]{4})([A-Z0-9])/, '$1-$2')
}

export function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Corrige o que o usuário costuma esquecer: http→https e domínio sem protocolo. */
export function normalizeLogoUrl(value: string) {
  const v = value.trim()
  if (!v) return ''
  if (v.startsWith('/')) return v
  if (/^https:\/\//i.test(v)) return v
  if (/^http:\/\//i.test(v)) return v.replace(/^http:\/\//i, 'https://')
  if (/^[^\s/]+\.[^\s/]+/.test(v)) return `https://${v}`
  return v
}

function isValidLogo(value: string) {
  if (!value) return true
  if (value.startsWith('/')) return !value.startsWith('//')
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

const looksLikeImage = (value: string) => value.startsWith('/') || /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(value)

/* ---------- estilos ---------- */

const inputBase =
  'mt-1.5 w-full rounded-xl border bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:ring-2'
const inputOk = 'border-white/10 focus:border-amber-400 focus:ring-amber-400/25'
const inputBad = 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/25'
const glass = 'rounded-2xl border border-white/10 bg-slate-900/50 p-4 shadow-[0_0_40px_-18px_rgba(251,191,36,0.35)] backdrop-blur-xl sm:p-5'

function Field({ id, label, error, hint, className = '', children }: { id: string; label: string; error?: FieldError; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div data-field={id} data-invalid={error ? 'true' : undefined} className={className}>
      <label htmlFor={`ev-${id}`} className="block text-xs font-medium text-slate-400">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`ev-${id}-msg`} role="alert" className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-rose-300 animate-in fade-in slide-in-from-top-1 duration-200">
          <CircleAlert size={12} className="shrink-0" />
          <span>{error.message}</span>
          {error.fix && (
            <button type="button" onClick={error.fix.run} className="rounded-md bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-100 hover:bg-rose-500/25">
              {error.fix.label}
            </button>
          )}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11px] leading-4 text-slate-600">{hint}</p>
      ) : null}
    </div>
  )
}

function SectionTitle({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/20">{icon}</span>
      <div>
        <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
        {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
      </div>
    </div>
  )
}

/** Valor em reais que "conta" até o novo número (GSAP). */
function Money({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLElement>(null)
  const last = useRef(value)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced()) {
      el.textContent = brl.format(value)
      last.current = value
      return
    }
    const state = { v: last.current }
    const tween = gsap.to(state, {
      v: value,
      duration: 0.6,
      ease: 'power2.out',
      onUpdate: () => {
        el.textContent = brl.format(state.v)
        last.current = state.v
      },
    })
    return () => {
      tween.kill()
    }
  }, [value])
  return (
    <b ref={ref} className={className}>
      {brl.format(value)}
    </b>
  )
}

/* ---------- validação ---------- */

function validate(v: CreateEventValues, set: Props['update']): Partial<Record<keyof CreateEventValues, FieldError>> {
  const e: Partial<Record<keyof CreateEventValues, FieldError>> = {}
  const isPF = v.organizationPersonType === 'PF'

  if (v.organizationName.trim().length < 2) e.organizationName = { message: 'Informe o nome da organização.' }

  const doc = isPF ? normalizeCpf(v.organizationDocument) : normalizeCnpj(v.organizationDocument)
  if (!doc) {
    if (!v.isTest) e.organizationDocument = { message: isPF ? 'Informe o CPF do titular.' : 'Informe o CNPJ do titular.' }
  } else if (isPF ? !isValidCpf(doc) : !isValidCnpj(doc)) {
    if (!isPF && isValidCpf(doc)) {
      e.organizationDocument = {
        message: 'Este número é um CPF, mas o tipo está como Pessoa jurídica.',
        fix: { label: 'Trocar para CPF', run: () => { set('organizationPersonType', 'PF'); set('organizationDocument', maskCpf(doc)) } },
      }
    } else if (isPF && doc.length === 14 && isValidCnpj(doc)) {
      e.organizationDocument = {
        message: 'Este número é um CNPJ, mas o tipo está como Pessoa física.',
        fix: { label: 'Trocar para CNPJ', run: () => { set('organizationPersonType', 'PJ'); set('organizationDocument', maskCnpj(doc)) } },
      }
    } else {
      e.organizationDocument = { message: isPF ? 'CPF inválido. Confira os 11 dígitos.' : 'CNPJ inválido. Confira os 14 caracteres.' }
    }
  }

  if (v.name.trim().length < 2) e.name = { message: 'Informe o nome do evento.' }
  if (!v.slug) e.slug = { message: 'Informe o endereço público do evento.' }
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v.slug)) e.slug = { message: 'Use apenas letras minúsculas, números e hífen (ex.: meu-evento).' }

  const logo = normalizeLogoUrl(v.logoUrl)
  if (logo && !isValidLogo(logo)) e.logoUrl = { message: 'Use um link https:// de imagem ou um caminho local que comece com /.' }

  if (!v.startsAt) e.startsAt = { message: 'Informe a data e hora de início.' }
  if (!v.venueName.trim()) e.venueName = { message: 'Informe o local do evento.' }

  const cap = Number(v.capacity)
  if (!v.capacity || !Number.isInteger(cap) || cap < 1) e.capacity = { message: 'A capacidade deve ser um número inteiro de 1 ou mais.' }

  const price = Number(v.price)
  if (v.price === '' || !Number.isFinite(price) || price < 0) e.price = { message: 'Informe um preço válido (0 ou mais).' }

  const fee = Number(v.platformFeePercent)
  if (v.platformFeePercent === '' || !Number.isFinite(fee) || fee < 0 || fee > 100) e.platformFeePercent = { message: 'A comissão deve ficar entre 0 e 100.' }

  if (v.startsAt && v.salesCutoffAt && v.salesCutoffAt > v.startsAt) e.salesCutoffAt = { message: 'O corte de vendas deve ser antes do início do evento.' }
  if (v.startsAt && v.expiresAt && v.expiresAt <= v.startsAt) e.expiresAt = { message: 'A expiração deve ser depois do início do evento.' }

  if (v.contractorCnpj.trim() && !isValidCnpj(v.contractorCnpj)) e.contractorCnpj = { message: 'CNPJ do contratante inválido.' }
  return e
}

/* ---------- componente ---------- */

export function CreateEventForm({ values, update, saving, loading, onSubmit }: Props) {
  const root = useRef<HTMLFormElement>(null)
  const slugTouched = useRef(false)
  const [touched, setTouched] = useState<Partial<Record<keyof CreateEventValues, boolean>>>({})
  const [attempts, setAttempts] = useState(0)
  const [logoFailed, setLogoFailed] = useState(false)

  const allErrors = useMemo(() => validate(values, update), [values, update])
  const show = (key: keyof CreateEventValues) => (attempts > 0 || touched[key] ? allErrors[key] : undefined)
  const touch = (key: keyof CreateEventValues) => setTouched((t) => (t[key] ? t : { ...t, [key]: true }))
  const errorCount = Object.keys(allErrors).length

  const logo = normalizeLogoUrl(values.logoUrl)
  const logoShowable = !!logo && isValidLogo(logo)
  useEffect(() => setLogoFailed(false), [logo])

  // slug automático a partir do nome, até o usuário editá-lo manualmente
  useEffect(() => {
    if (!slugTouched.current) update('slug', slugify(values.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.name])

  // entrada em sequência das seções
  useEffect(() => {
    if (reduced() || !root.current) return
    const ctx = gsap.context(() => {
      gsap.from('[data-sec]', { opacity: 0, y: 18, duration: 0.55, ease: 'power2.out', stagger: 0.08, clearProps: 'opacity,transform' })
    }, root)
    return () => ctx.revert()
  }, [])

  // ao tentar enviar com erro: foca o primeiro campo e treme os inválidos
  useEffect(() => {
    if (!attempts || !root.current) return
    const invalid = Array.from(root.current.querySelectorAll<HTMLElement>('[data-invalid="true"]'))
    if (!invalid.length) return
    const first = invalid[0]
    first.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' })
    first.querySelector<HTMLElement>('input,select')?.focus({ preventScroll: true })
    if (!reduced()) gsap.fromTo(invalid, { x: -7 }, { x: 0, duration: 0.7, ease: 'elastic.out(1,0.25)', clearProps: 'x' })
  }, [attempts])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    setAttempts((n) => n + 1)
    if (errorCount > 0) return
    onSubmit({
      ...values,
      organizationDocument: values.organizationPersonType === 'PF' ? normalizeCpf(values.organizationDocument) : normalizeCnpj(values.organizationDocument),
      logoUrl: logo,
      slug: values.slug.trim(),
    })
  }

  const price = Number(values.price) || 0
  const fee = (price * (Number(values.platformFeePercent) || 0)) / 100
  const cls = (key: keyof CreateEventValues) => `${inputBase} ${show(key) ? inputBad : inputOk}`
  const aria = (key: keyof CreateEventValues) => ({ 'aria-invalid': show(key) ? true : undefined, 'aria-describedby': show(key) ? `ev-${key}-msg` : undefined })
  const isPF = values.organizationPersonType === 'PF'

  return (
    <form ref={root} onSubmit={submit} noValidate className="mt-4 space-y-4">
      <fieldset data-sec className={glass}>
        <SectionTitle icon={<Building2 size={17} />} title="Organização" subtitle="Quem é o titular do evento" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="organizationName" label="Organização" error={show('organizationName')}>
            <input id="ev-organizationName" value={values.organizationName} onChange={(e) => update('organizationName', e.target.value)} onBlur={() => touch('organizationName')} className={cls('organizationName')} {...aria('organizationName')} />
          </Field>
          <Field id="organizationPersonType" label="Tipo do titular">
            <select
              id="ev-organizationPersonType"
              value={values.organizationPersonType}
              onChange={(e) => {
                const next = e.target.value as 'PF' | 'PJ'
                update('organizationPersonType', next)
                update('organizationDocument', next === 'PF' ? maskCpf(values.organizationDocument) : maskCnpj(values.organizationDocument))
              }}
              className={`${inputBase} ${inputOk}`}
            >
              <option value="PJ">Pessoa jurídica · CNPJ</option>
              <option value="PF">Pessoa física · CPF</option>
            </select>
          </Field>
          <Field id="organizationDocument" label={isPF ? 'CPF do titular' : 'CNPJ do titular'} error={show('organizationDocument')} hint={values.isTest ? 'Opcional em evento de teste. Se preencher, precisa ser válido.' : 'Eventos futuros deste titular serão vinculados ao mesmo documento.'} className="sm:col-span-2">
            <input
              id="ev-organizationDocument"
              inputMode={isPF ? 'numeric' : 'text'}
              autoComplete="off"
              placeholder={isPF ? '000.000.000-00' : '00.000.000/0000-00'}
              value={values.organizationDocument}
              onChange={(e) => update('organizationDocument', isPF ? maskCpf(e.target.value) : maskCnpj(e.target.value))}
              onBlur={() => touch('organizationDocument')}
              className={cls('organizationDocument')}
              {...aria('organizationDocument')}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset data-sec className={glass}>
        <SectionTitle icon={<Ticket size={17} />} title="Evento" subtitle="Informações da vitrine pública" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Nome do evento" error={show('name')}>
            <input id="ev-name" value={values.name} onChange={(e) => update('name', e.target.value)} onBlur={() => touch('name')} className={cls('name')} {...aria('name')} />
          </Field>
          <Field id="category" label="Categoria">
            <input id="ev-category" value={values.category} onChange={(e) => update('category', e.target.value)} className={`${inputBase} ${inputOk}`} />
          </Field>
          <Field id="slug" label="Slug público" error={show('slug')} hint={values.slug ? `Endereço: /evento/${values.slug}` : 'Gerado automaticamente a partir do nome.'} className="sm:col-span-2">
            <input
              id="ev-slug"
              autoCapitalize="none"
              value={values.slug}
              onChange={(e) => {
                slugTouched.current = true
                update('slug', slugify(e.target.value))
              }}
              onBlur={() => touch('slug')}
              className={cls('slug')}
              {...aria('slug')}
            />
          </Field>
          <Field id="logoUrl" label="Logo própria do evento · URL HTTPS ou caminho público local" error={show('logoUrl')} hint="Link direto de uma imagem (ex.: https://.../logo.png). Será exibida na página de compra e no ingresso nominal." className="sm:col-span-2">
            <input
              id="ev-logoUrl"
              maxLength={1000}
              inputMode="url"
              autoCapitalize="none"
              value={values.logoUrl}
              onChange={(e) => update('logoUrl', e.target.value)}
              onBlur={() => {
                touch('logoUrl')
                if (logo !== values.logoUrl) update('logoUrl', logo)
              }}
              placeholder="https://.../logo.png ou /event-logos/logo.svg"
              className={cls('logoUrl')}
              {...aria('logoUrl')}
            />
            {logoShowable && (
              <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/60 p-2.5 animate-in fade-in duration-200">
                {!logoFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="Pré-visualização da logo" onError={() => setLogoFailed(true)} className="h-12 w-12 rounded-lg bg-white/5 object-contain" />
                ) : (
                  <span className="grid h-12 w-12 place-items-center rounded-lg bg-amber-400/10 text-amber-300"><CircleAlert size={18} /></span>
                )}
                <p className={`text-[11px] leading-4 ${logoFailed || !looksLikeImage(logo) ? 'text-amber-300' : 'text-slate-500'}`}>
                  {logoFailed || !looksLikeImage(logo) ? 'Não consegui carregar uma imagem neste link. Parece uma página, não um arquivo de imagem. Você ainda pode criar o evento, mas a logo não vai aparecer.' : 'Pré-visualização da logo.'}
                </p>
              </div>
            )}
          </Field>
          <Field id="startsAt" label="Início · Brasília" error={show('startsAt')}>
            <input id="ev-startsAt" type="datetime-local" value={values.startsAt} onChange={(e) => update('startsAt', e.target.value)} onBlur={() => touch('startsAt')} className={cls('startsAt')} {...aria('startsAt')} />
          </Field>
          <Field id="venueName" label="Local" error={show('venueName')}>
            <input id="ev-venueName" value={values.venueName} onChange={(e) => update('venueName', e.target.value)} onBlur={() => touch('venueName')} className={cls('venueName')} {...aria('venueName')} />
          </Field>
        </div>
      </fieldset>

      <fieldset data-sec className={glass}>
        <SectionTitle icon={<Wallet size={17} />} title="Lote e preços" subtitle="Quanto custa e quanto cada lado recebe" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="capacity" label="Capacidade" error={show('capacity')}>
            <input id="ev-capacity" type="number" inputMode="numeric" min="1" step="1" value={values.capacity} onChange={(e) => update('capacity', e.target.value)} onBlur={() => touch('capacity')} className={cls('capacity')} {...aria('capacity')} />
          </Field>
          <Field id="price" label="Preço do lote (R$)" error={show('price')}>
            <input id="ev-price" type="number" inputMode="decimal" min="0" step="0.01" value={values.price} onChange={(e) => update('price', e.target.value)} onBlur={() => touch('price')} className={cls('price')} {...aria('price')} />
          </Field>
          <Field id="lotName" label="Nome do lote">
            <input id="ev-lotName" value={values.lotName} onChange={(e) => update('lotName', e.target.value)} className={`${inputBase} ${inputOk}`} />
          </Field>
          <Field id="platformFeePercent" label="Comissão plataforma (%)" error={show('platformFeePercent')}>
            <input id="ev-platformFeePercent" type="number" inputMode="decimal" min="0" max="100" step="0.01" value={values.platformFeePercent} onChange={(e) => update('platformFeePercent', e.target.value)} onBlur={() => touch('platformFeePercent')} className={cls('platformFeePercent')} {...aria('platformFeePercent')} />
          </Field>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/70 p-3.5 text-xs">
          <p className="font-medium text-slate-300">Simulador de divisão em tempo real</p>
          <div className="mt-2 grid grid-cols-3 gap-2 text-slate-500">
            <span>Cliente paga<br /><Money value={price} className="text-sm text-slate-100" /></span>
            <span>Plataforma<br /><Money value={fee} className="text-sm text-amber-300" /></span>
            <span>Contratante<br /><Money value={price - fee} className="text-sm text-emerald-300" /></span>
          </div>
          <p className="mt-2 text-[10px] text-slate-600">Simulação antes das tarifas do Mercado Pago; sem cobrança real.</p>
        </div>
      </fieldset>

      <fieldset data-sec className={glass}>
        <SectionTitle icon={<CalendarClock size={17} />} title="Prazos e extras" subtitle="Horários digitados são interpretados como Brasília" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="salesCutoffAt" label="Corte de vendas · Brasília" error={show('salesCutoffAt')} hint="Opcional. Fecha apenas novas vendas online.">
            <input id="ev-salesCutoffAt" type="datetime-local" value={values.salesCutoffAt} onChange={(e) => update('salesCutoffAt', e.target.value)} onBlur={() => touch('salesCutoffAt')} className={cls('salesCutoffAt')} {...aria('salesCutoffAt')} />
          </Field>
          <Field id="expiresAt" label="Expiração final · Brasília" error={show('expiresAt')} hint="Opcional. Encerra o evento e os logins do contratante.">
            <input id="ev-expiresAt" type="datetime-local" value={values.expiresAt} onChange={(e) => update('expiresAt', e.target.value)} onBlur={() => touch('expiresAt')} className={cls('expiresAt')} {...aria('expiresAt')} />
          </Field>
          <Field id="contractorCnpj" label="CNPJ do contratante (opcional)" error={show('contractorCnpj')} hint="Para titular pessoa jurídica, o CNPJ do titular é usado." className="sm:col-span-2">
            <input
              id="ev-contractorCnpj"
              autoComplete="off"
              placeholder="00.000.000/0000-00"
              value={values.contractorCnpj}
              onChange={(e) => update('contractorCnpj', maskCnpj(e.target.value))}
              onBlur={() => touch('contractorCnpj')}
              className={cls('contractorCnpj')}
              {...aria('contractorCnpj')}
            />
          </Field>
          <button
            type="button"
            role="switch"
            aria-checked={values.isTest}
            onClick={() => update('isTest', !values.isTest)}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition sm:col-span-2 ${values.isTest ? 'border-sky-400/50 bg-sky-400/10' : 'border-white/10 bg-slate-950/60 hover:border-white/20'}`}
          >
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${values.isTest ? 'bg-sky-400' : 'bg-slate-700'}`}>
              <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ${values.isTest ? 'translate-x-5' : ''}`} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-medium text-slate-100"><FlaskConical size={15} className="text-sky-300" /> Evento de teste · {values.isTest ? 'Ativado' : 'Desativado'}</span>
              <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">As compras são simuladas: o pagamento é aprovado na hora, sem Mercado Pago e sem cobrança. Não entra nos totais financeiros. Não dá para mudar depois de criado.</span>
            </span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={values.barModuleEnabled}
            onClick={() => update('barModuleEnabled', !values.barModuleEnabled)}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition sm:col-span-2 ${values.barModuleEnabled ? 'border-amber-400/50 bg-amber-400/10' : 'border-white/10 bg-slate-950/60 hover:border-white/20'}`}
          >
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${values.barModuleEnabled ? 'bg-amber-400' : 'bg-slate-700'}`}>
              <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ${values.barModuleEnabled ? 'translate-x-5' : ''}`} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-medium text-slate-100"><Beer size={15} className="text-amber-300" /> Módulo Bar &amp; Fichas · {values.barModuleEnabled ? 'Ativado' : 'Desativado'}</span>
              <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">Habilita venda de fichas e o ponto de venda do bar neste evento.</span>
            </span>
          </button>
        </div>
      </fieldset>

      <div data-sec className="sticky bottom-3 z-10">
        {attempts > 0 && errorCount > 0 && (
          <p role="alert" className="mb-2 rounded-xl border border-rose-500/30 bg-rose-950/80 px-3 py-2 text-xs text-rose-200 backdrop-blur animate-in fade-in slide-in-from-bottom-1 duration-200">
            {errorCount === 1 ? 'Há 1 campo para corrigir acima.' : `Há ${errorCount} campos para corrigir acima.`}
          </p>
        )}
        <button
          type="submit"
          disabled={saving || loading}
          className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} className="transition-transform group-hover:rotate-90" />}
          {saving ? 'Criando evento…' : values.isTest ? 'Criar evento de teste' : 'Criar evento publicado'}
        </button>
      </div>
    </form>
  )
}
