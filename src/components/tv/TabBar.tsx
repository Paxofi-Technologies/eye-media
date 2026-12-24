'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/tv', label: 'Home', icon: <path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" /> },
  { href: '/tv/channel', label: 'Watch TV', icon: <path d="M4 5h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM8 21h8M10 8.5v5l4.5-2.5z" /> },
  { href: '/tv/live', label: 'Live', icon: <path d="M12 14a2 2 0 100-4 2 2 0 000 4zM7.8 16.2a6 6 0 010-8.4M16.2 7.8a6 6 0 010 8.4M5 19a10 10 0 010-14M19 5a10 10 0 010 14" /> },
  { href: '/tv/schedule', label: 'Guide', icon: <path d="M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M8 3v4M16 3v4" /> },
  { href: '/tv/archive', label: 'Archive', icon: <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" /> },
]

/** Phone menu fixed to the bottom of the screen; it replaces the header menu there. */
export function TabBar() {
  const pathname = usePathname()
  return (
    <nav className="tab-bar" aria-label="Eye TV sections">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={(t.href === '/tv' ? pathname === '/tv' : pathname.startsWith(t.href)) ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {t.icon}
          </svg>
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
