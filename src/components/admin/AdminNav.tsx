'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

const ICONS: Record<string, React.ReactNode> = {
  graphics: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M6.5 15.5h7M6.5 12.5h4M17 8h.01" />
    </>
  ),
  queue: (
    <>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
    </>
  ),
  videos: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1" />
      <path d="M3 9h18M9 21V9" />
    </>
  ),
  live: (
    <>
      <rect x="2" y="6" width="15" height="12" rx="2" />
      <path d="M22 8l-5 4 5 4V8z" />
    </>
  ),
  channel: (
    <>
      <rect x="2" y="4" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 18v3M9 9l5 3-5 3V9z" />
    </>
  ),
  day: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M8.5 15.5l2.5 2.5 4.5-4.5" />
    </>
  ),
  timetable: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  programmes: (
    <>
      <rect x="3" y="4" width="7.5" height="7" rx="1.5" />
      <rect x="13.5" y="4" width="7.5" height="7" rx="1.5" />
      <rect x="3" y="14" width="7.5" height="7" rx="1.5" />
      <rect x="13.5" y="14" width="7.5" height="7" rx="1.5" />
    </>
  ),
  audience: (
    <>
      <path d="M3 21h18" />
      <path d="M6 17v-5M11 17V7M16 17v-8M21 17v-3" />
    </>
  ),
  audit: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
      <path d="M12 7v5l3 3" />
    </>
  ),
  system: (
    <>
      <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M1 21v-1a6 6 0 0112 0v1M17 11a3 3 0 100-6M23 21v-1a5 5 0 00-4-4.9" />
    </>
  ),
}

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: string; badge?: number }

/** Staff menu, grouped by area. On phones it folds behind a Menu button in the top bar. */
export function AdminNav({ items, children }: { items: NavItem[]; children?: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="admin-menu-btn" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
        </svg>
        {open ? 'Close' : 'Menu'}
      </button>
      <div className="admin-menu" id="admin-menu" data-open={open}>
        <nav className="admin-nav" aria-label="Admin">
          {items.map((item, i) => {
            const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href)
            return [
              item.group !== items[i - 1]?.group && <h2 key={item.group}>{item.group}</h2>,
              <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} onClick={() => setOpen(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {ICONS[item.icon]}
                </svg>
                {item.label}
                {item.badge ? (
                  <span className="badge-count" aria-label={`${item.badge} waiting`}>
                    {item.badge}
                  </span>
                ) : null}
              </Link>,
            ]
          })}
        </nav>
        {children}
      </div>
    </>
  )
}
