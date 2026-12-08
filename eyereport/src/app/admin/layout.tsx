import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import '@/styles/admin.css'
import { Logo } from '@/components/Logo'
import { StaffSidebar, type StaffNavItem } from '@/components/StaffSidebar'
import { SIDEBAR_COOKIE } from '@/lib/staff-nav'
import { ROLE_LABELS, can } from '@/lib/rbac'
import { getCurrentStaff } from '@/lib/staff-auth'
import { staffLogout } from './actions'

export const metadata: Metadata = { title: { default: 'Staff', template: '%s · EyeReport staff' }, robots: { index: false, follow: false } }

/** The staff side of EyeReport (D31): its own collapsible sidebar, no citizen links. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentStaff()
  const ready = me && !me.mustChangePassword
  const logo = <Logo href={ready ? '/admin' : '/admin/login'} sub="REPORT · STAFF" label="EyeReport staff" />
  const skip = (
    <a className="skip-link" href="#main">
      Skip to content
    </a>
  )

  const items: StaffNavItem[] = !ready ? [] : [
    { href: '/admin', label: 'Review queue', icon: 'queue' },
    { href: '/admin/projects', label: 'Projects', icon: 'projects' },
    ...(can(me.role, 'queue.moderate') ? [{ href: '/admin/ratings', label: 'Rating comments', icon: 'ratings' } as const] : []),
    ...(can(me.role, 'directory.edit') ? [{ href: '/admin/councils', label: 'Council figures', icon: 'councils' } as const] : []),
    ...(can(me.role, 'users.manage') ? [{ href: '/admin/users', label: 'Staff', icon: 'staff' } as const] : []),
    ...(can(me.role, 'settings.manage') ? [{ href: '/admin/settings', label: 'Settings', icon: 'settings' } as const] : []),
    ...(can(me.role, 'audit.view') ? [{ href: '/admin/audit', label: 'Activity log', icon: 'audit' } as const] : []),
  ]
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed'
  // <main> stays in the same place whether or not the menu shows, so a page keeps its state when the menu appears
  // (e.g. the "password changed" message after a first sign-in).
  return (
    <>
      {skip}
      <div className={ready ? `staff-shell${collapsed ? ' collapsed' : ''}` : undefined}>
        {ready ? (
          <StaffSidebar items={items} who={{ name: me.name, role: ROLE_LABELS[me.role] }} initialCollapsed={collapsed} logo={logo} signOut={staffLogout} />
        ) : (
          // Signing in or choosing a first password: no menu yet.
          <header className="site admin-header">
            <div className="header-row">
              {logo}
              {me && (
                <div className="header-actions" style={{ marginLeft: 'auto' }}>
                  <span className="admin-who">
                    {me.name} · {ROLE_LABELS[me.role]}
                  </span>
                  <form action={staffLogout}>
                    <button className="btn btn-ghost btn-sm" type="submit">
                      Sign out
                    </button>
                  </form>
                </div>
              )}
            </div>
          </header>
        )}
        <main id="main" className="admin-main">
          <div className="wrap">{children}</div>
        </main>
      </div>
    </>
  )
}
