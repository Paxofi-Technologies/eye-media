'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { SIDEBAR_COOKIE } from '@/lib/staff-nav'

export type StaffNavItem = { href: string; label: string; icon: keyof typeof ICONS }


const path = (d: string) => <path d={d} />
const ICONS = {
  queue: path('M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6l2-8z'),
  projects: path('M4 21V8l8-5 8 5v13M9 21v-6h6v6M4 21h16'),
  ratings: path('M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.3 9.2l6.1-.6L12 3z'),
  councils: path('M4 20V10M10 20V4M16 20v-7M21 20H3'),
  staff: path('M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 010 7.5M22 21c0-3-1.5-5-4-5.7'),
  settings: path('M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z'),
  audit: path('M12 7v5l3 2M21 12a9 9 0 11-9-9 9 9 0 019 9z'),
  account: path('M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6'),
  signout: path('M15 4h4v16h-4M10 17l5-5-5-5M15 12H3'),
  collapse: path('M15 6l-6 6 6 6'),
  menu: path('M4 6h16M4 12h16M4 18h16'),
}

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="side-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

/** The review queue also covers each report's page; every other entry covers the pages under it. */
function isCurrent(pathname: string, href: string) {
  if (href === '/admin') return pathname === '/admin' || pathname.startsWith('/admin/reports')
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function StaffSidebar({
  items,
  who,
  initialCollapsed,
  logo,
  signOut,
}: {
  items: StaffNavItem[]
  who: { name: string; role: string }
  initialCollapsed: boolean
  logo: React.ReactNode
  signOut: () => Promise<void>
}) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  // The drawer on phones belongs to the page it was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const setOpen = (v: boolean) => setOpenOn(v ? pathname : null)

  // Escape closes it too.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenOn(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'open'}; path=/admin; max-age=31536000; samesite=lax`
  }

  const link = (href: string, label: string, icon: keyof typeof ICONS, current: boolean, sub?: string) => (
    <Link key={href} href={href} className="side-link" aria-current={current ? 'page' : undefined} title={collapsed ? (sub ? `${label} · ${sub}` : label) : undefined}>
      <Icon name={icon} />
      <span className="side-label">
        {label}
        {sub && <small className="side-sub">{sub}</small>}
      </span>
    </Link>
  )

  return (
    <>
      <div className="staff-topbar">
        {logo}
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-controls="staff-sidebar" onClick={() => setOpen(true)} data-testid="staff-menu-open">
          <Icon name="menu" /> Menu
        </button>
      </div>
      {open && <div className="staff-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="staff-sidebar" className={`staff-sidebar${collapsed ? ' collapsed' : ''}${open ? ' open' : ''}`} data-testid="staff-sidebar" data-collapsed={collapsed ? 'true' : 'false'}>
        <div className="side-brand">{logo}</div>
        <nav className="side-nav" aria-label="Staff">
          {items.map((i) => link(i.href, i.label, i.icon, isCurrent(pathname, i.href)))}
        </nav>
        <div className="side-foot">
          {link('/admin/account', who.name, 'account', pathname === '/admin/account', who.role)}
          <form action={signOut}>
            <button type="submit" className="side-link" title={collapsed ? 'Sign out' : undefined}>
              <Icon name="signout" />
              <span className="side-label">Sign out</span>
            </button>
          </form>
          <button type="button" className="side-link side-collapse" onClick={toggle} aria-pressed={collapsed} data-testid="staff-menu-collapse" title={collapsed ? 'Expand menu' : undefined}>
            <Icon name="collapse" />
            <span className="side-label">{collapsed ? 'Expand menu' : 'Collapse menu'}</span>
          </button>
          <button type="button" className="side-link side-close" onClick={() => setOpen(false)}>
            <Icon name="collapse" />
            <span className="side-label">Close menu</span>
          </button>
        </div>
      </aside>
    </>
  )
}
