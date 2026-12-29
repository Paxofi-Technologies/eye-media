import Link from 'next/link'
import '@/styles/public.css'
import { BrandProvider, Logo } from '@/components/Logo'
import { getBrand } from '@/lib/brand'
import { TabBar } from '@/components/tv/TabBar'
import { NavLinks } from '@/components/tv/NavLinks'
import { getLatest } from '@/lib/tv'

export const dynamic = 'force-dynamic'

export default async function TvLayout({ children }: { children: React.ReactNode }) {
  const [headlines, brand] = await Promise.all([getLatest(6), getBrand()])

  return (
    <BrandProvider value={brand}>
    <div className="tv-site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site">
        <div className="header-row">
          <Logo href="/tv" sub="TV" label="Eye TV home" />
          <NavLinks />
          <div className="header-actions">
            <Link className="search-pill" href="/tv/archive" aria-label="Search Eye TV">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.6" y2="16.6" />
              </svg>
              <span>Search Eye TV</span>
            </Link>
          </div>
        </div>
        {headlines.length > 0 && (
          <div className="ticker">
            <div className="ticker-inner">
              <span className="ticker-label">Latest</span>
              <div className="ticker-track">
                {/* Rendered twice for a seamless loop; the duplicate is hidden from assistive tech. */}
                {[0, 1].map((copy) =>
                  headlines.map((h) => (
                    <Link
                      key={`${copy}-${h.id}`}
                      href={`/tv/${h.slug}`}
                      aria-hidden={copy === 1 ? true : undefined}
                      tabIndex={copy === 1 ? -1 : undefined}
                    >
                      {h.title}
                    </Link>
                  )),
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="main">{children}</main>

      <footer className="site">
        <div className="wrap">
          <div className="footer-grid">
            <div>
              <Logo href="/tv" sub="TV" label="Eye TV home" />
              <p className="footer-about">
                The video newsroom of Eye Media Group: reports, live coverage and programmes from Lagos. Truth, for a more informed
                tomorrow.
              </p>
            </div>
            <div>
              <h2>Eye TV</h2>
              <ul>
                <li><Link href="/tv/channel">Watch Eye TV</Link></li>
                <li><Link href="/tv/live">Live events</Link></li>
                <li><Link href="/tv/schedule">TV guide</Link></li>
                <li><Link href="/tv/programmes">Programmes</Link></li>
                <li><Link href="/tv/archive">Archive</Link></li>
                <li><Link href="/tv/editorial-policy">Editorial policy</Link></li>
              </ul>
            </div>
            <div>
              <h2>About</h2>
              <ul>
                <li><Link href="/tv/editorial-policy#review">How reports are reviewed</Link></li>
              </ul>
            </div>
            <div>
              <h2>Eye Media Group</h2>
              <ul>
                <li>Eye Report — citizen reports</li>
                <li>Eye News — coming soon</li>
                <li>Eye Photo — coming soon</li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Eye Media Group · Lagos, Nigeria</span>
            <span>
              <Link href="/admin">Staff sign-in</Link> · Consistent. Credible. Impactful.
            </span>
          </div>
        </div>
      </footer>
      <TabBar />
    </div>
    </BrandProvider>
  )
}
