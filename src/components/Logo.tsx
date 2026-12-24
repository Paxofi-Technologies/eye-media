'use client'

import Link from 'next/link'
import { createContext, useContext } from 'react'
import type { Brand } from '@/lib/on-air'

const BrandContext = createContext<Brand>({ logo: null, symbol: null })
/** Makes the uploaded logo and symbol (if any) available to everything below. */
export const BrandProvider = BrandContext.Provider

/** The small symbol: the uploaded one, or the built-in eye. An <svg> either way, so the same styles size it. */
export function EyeGlyph() {
  const { symbol } = useContext(BrandContext)
  if (symbol) {
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <image href={symbol.url} width="48" height="48" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 -4 48 48" fill="none" aria-hidden="true">
      <path
        d="M4 24C10 12 18 7 24 7C30 7 38 12 44 24C38 30 30 33 24 33C18 33 10 30 4 24Z"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M24 15C20 15 17 18 18.5 21.5C19.5 24 22 24.5 22 22.5C22 21 20.5 21 20.5 22.5C20.5 25 24 26 26 23.5"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

export function Logo({ href, sub, label }: { href: string; sub: string; label?: string }) {
  const { logo } = useContext(BrandContext)
  if (logo) {
    return (
      <Link className="brand-mark" href={href} aria-label={label ?? `Eye ${sub}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brand-img" src={logo.url} width={logo.width} height={logo.height} alt="" />
      </Link>
    )
  }
  return (
    <Link className="brand-mark" href={href} aria-label={label ?? `Eye ${sub}`}>
      <span className="logo-icon">
        <EyeGlyph />
      </span>
      <span className="brand-text" aria-hidden="true">
        <span className="eye">EYE</span>
        <span className="rule" />
        <span className="sub">{sub}</span>
      </span>
    </Link>
  )
}
