import type { Metadata } from 'next'
import Link from 'next/link'
import '@/styles/admin.css'
import { AdminNav, type NavItem } from '@/components/admin/AdminNav'
import { BrandProvider, Logo } from '@/components/Logo'
import { getBrand } from '@/lib/brand'
import { getQueueCount } from '@/lib/admin'
import { requireStaff } from '@/lib/auth'
import { initials } from '@/lib/format'
import { ROLE_LABELS, can } from '@/lib/rbac'
import { logout } from '../actions'

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Eye TV Admin' }, robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff()
  const [queueCount, brand] = await Promise.all([can(user.role, 'queue.view') ? getQueueCount() : 0, getBrand()])

  const items: NavItem[] = [
    { href: '/admin', label: 'Moderation Queue', icon: 'queue', group: 'Newsroom', badge: queueCount },
    { href: '/admin/videos', label: 'Video Registry', icon: 'videos', group: 'Newsroom' },
  ]
  if (can(user.role, 'live.manage')) items.push({ href: '/admin/live', label: 'Live & Schedule', icon: 'live', group: 'On air' })
  if (can(user.role, 'channel.manage')) items.push({ href: '/admin/channel', label: 'Channel schedule', icon: 'channel', group: 'On air' })
  if (can(user.role, 'channel.manage')) {
    items.push({ href: '/admin/day', label: 'Fill the day', icon: 'day', group: 'On air' })
    items.push({ href: '/admin/timetable', label: 'Daily timetable', icon: 'timetable', group: 'On air' })
    items.push({ href: '/admin/programmes', label: 'Programmes', icon: 'programmes', group: 'On air' })
  }
  if (can(user.role, 'channel.manage')) items.push({ href: '/admin/on-air', label: 'On-air graphics', icon: 'graphics', group: 'On air' })
  if (can(user.role, 'channel.manage')) items.push({ href: '/admin/audience', label: 'Channel audience', icon: 'audience', group: 'On air' })
  if (can(user.role, 'audit.view')) items.push({ href: '/admin/audit', label: 'Audit & History', icon: 'audit', group: 'Administration' })
  if (can(user.role, 'users.manage')) items.push({ href: '/admin/users', label: 'Staff Users', icon: 'users', group: 'Administration' })
  if (can(user.role, 'users.manage')) items.push({ href: '/admin/system', label: 'System check', icon: 'system', group: 'Administration' })

  return (
    <BrandProvider value={brand}>
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Logo href="/admin" sub="TV Studio" label="Eye TV admin home" />
        <AdminNav items={items}>
          <div className="sidebar-foot">
            <div className="who">
              <div className="avatar" aria-hidden="true">
                {initials(user.name)}
              </div>
              <div>
                <div className="name">{user.name}</div>
                <div className="role">{ROLE_LABELS[user.role]}</div>
              </div>
            </div>
            <div className="sidebar-links">
              <Link className="link-btn" href="/tv">
                View Eye TV
              </Link>
              <form action={logout}>
                <button className="link-btn" type="submit">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </AdminNav>
      </aside>
      <main className="admin-main" id="main">
        {children}
      </main>
    </div>
    </BrandProvider>
  )
}
