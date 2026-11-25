import { isValidCpf, isValidCnpj, normalizeCpf, normalizeCnpj } from './validation'

export type OrganizationPersonType = 'PF' | 'PJ'
export type AccessType = 'FIXED' | 'TEMPORARY'

export const ORGANIZATION_PERMISSIONS = [
  'event.view',
  'sales.view',
  'finance.organizer.view',
  'finance.platform.view',
  'buyers.view',
  'checkins.view',
  'gate.operate',
  'bar.operate',
  'reports.export',
  'users.manage',
  'event.configure',
] as const
export type OrganizationPermission = typeof ORGANIZATION_PERMISSIONS[number]

export function normalizeOrganizationDocument(type: OrganizationPersonType, value: unknown): string {
  return type === 'PF' ? normalizeCpf(value) : normalizeCnpj(value)
}

export function isValidOrganizationDocument(type: OrganizationPersonType, value: unknown): boolean {
  return type === 'PF' ? isValidCpf(value) : isValidCnpj(value)
}

export function defaultPermissions(role: 'SUPER_ADMIN' | 'CONTRATANTE' | 'PORTARIA_BAR'): OrganizationPermission[] {
  if (role === 'SUPER_ADMIN') return [...ORGANIZATION_PERMISSIONS]
  if (role === 'PORTARIA_BAR') return ['event.view', 'gate.operate', 'bar.operate']
  return ['event.view', 'sales.view', 'finance.organizer.view', 'checkins.view', 'gate.operate']
}

export function hasPermission(permissions: unknown, permission: OrganizationPermission): boolean {
  return Array.isArray(permissions) && permissions.includes(permission)
}
