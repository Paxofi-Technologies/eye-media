import type { Metadata } from 'next'
import Link from 'next/link'
import '@/styles/admin.css'
import { Logo } from '@/components/Logo'
import { ROLE_LABELS, can } from '@/lib/rbac'
import { getCurrentStaff } from '@/lib/staff-auth'
import { staffLogout } from './actions'

export const metadata: Metadata = { title: { default: 'Staff', template: '%s · EyeReport staff' }, robots: { index: false, follow: false } }

/** The staff side of EyeReport (D31): its own header, no citizen links. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentStaff()
  const ready = me && !me.mustChangePassword
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site admin-header">
        <div className="header-row">
          <Logo href={ready ? '/admin' : '/admin/login'} sub="REPORT · STAFF" label="EyeReport staff" />
          <nav className="primary" aria-label="Staff">
            {ready && (
              <>
                <Link href="/admin">Review queue</Link>
                <Link href="/admin/projects">Projects</Link>
                {can(me.role, 'queue.moderate') && <Link href="/admin/ratings">Rating comments</Link>}
                {can(me.role, 'directory.edit') && <Link href="/admin/councils">Council figures</Link>}
                {can(me.role, 'users.manage') && <Link href="/admin/users">Staff</Link>}
                {can(me.role, 'settings.manage') && <Link href="/admin/settings">Settings</Link>}
                {can(me.role, 'audit.view') && <Link href="/admin/audit">Activity log</Link>}
              </>
            )}
          </nav>
          {me && (
            <div className="header-actions">
              <Link className="admin-who" href="/admin/account">
                {me.name} · {ROLE_LABELS[me.role]}
              </Link>
              <form action={staffLogout}>
                <button className="btn btn-ghost btn-sm" type="submit">
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </header>
      <main id="main" className="admin-main">
        <div className="wrap">{children}</div>
      </main>
    </>
  )
}
