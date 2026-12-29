'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// "Watch TV" (the channel) and "Live events" (one-off broadcasts) are named apart so they are not confused (CR-001 §9).
const LINKS = [
  { href: '/tv', label: 'Home', home: true },
  { href: '/tv/channel', label: 'Watch TV', prominent: true },
  { href: '/tv/live', label: 'Live events' },
  { href: '/tv/schedule', label: 'TV guide' },
  { href: '/tv/programmes', label: 'Programmes' },
  { href: '/tv/archive', label: 'Archive' },
]

export function NavLinks() {
  const pathname = usePathname()
  return (
    <nav className="primary" aria-label="Eye TV">
      {LINKS.map((l) => {
        const active = l.href === '/tv' ? pathname === '/tv' : pathname.startsWith(l.href)
        return (
          <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined} className={l.prominent ? 'nav-watch' : l.home ? 'nav-home' : undefined}>
            {l.prominent && <span className="nav-watch-dot" aria-hidden="true" />}
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
