import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { PlatformDashboard } from '@/components/admin/PlatformDashboard'
import { ScopedEventConsole } from '@/components/admin/ScopedEventConsole'
import { PasswordChangeGate } from '@/components/admin/PasswordChangeGate'
import { SmoothScroll } from '@/components/SmoothScroll'

export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (session.mustChangePassword) return <PasswordChangeGate username={session.username} />
  if (session.role === 'SUPER_ADMIN') return <><SmoothScroll /><PlatformDashboard /></>
  return <ScopedEventConsole role={session.role} username={session.username} />
}
