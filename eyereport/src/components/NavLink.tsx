'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** A menu link that marks itself as current on its own page and the pages under it. */
export function NavLink({ href, also, className, children }: { href: string; also?: string; className?: string; children: React.ReactNode }) {
  const pathname = usePathname()
  const on = [href, also].some((h) => h && (pathname === h || pathname.startsWith(`${h}/`)))
  return (
    <Link href={href} className={className} aria-current={on ? 'page' : undefined}>
      {children}
    </Link>
  )
}
