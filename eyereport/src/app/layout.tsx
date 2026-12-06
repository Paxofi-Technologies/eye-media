import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { Montserrat } from 'next/font/google'
import '@/styles/tokens.css'
import '@/styles/base.css'
import '@/styles/public.css'
import '@/styles/report.css'
import { Logo } from '@/components/Logo'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { siteUrl } from '@/lib/site'
import { logout } from './actions'

const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], display: 'swap', variable: '--font-montserrat' })

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'EyeReport — Report what you see', template: '%s · EyeReport' },
  description:
    'EyeReport by Eye Media Group: report what is happening in your community, from accidents, flooding and crime to failed public services and elections. Every report is reviewed by our editors before it is published.',
  applicationName: 'EyeReport',
  openGraph: { siteName: 'EyeReport', type: 'website', locale: 'en_NG' },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = { themeColor: '#0B0B0B', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export const dynamic = 'force-dynamic'

// The sister platforms of Eye Media Group, each on its own address (decision D30).
const EYE_TV = process.env.EYE_TV_URL?.trim() || 'https://webtv.eyemedia.ng'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const citizen = await getCurrentCitizen()
  return (
    <html lang="en-NG" className={montserrat.variable}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="site">
          <div className="header-row">
            <Logo href="/" sub="REPORT" label="EyeReport home" />
            <nav className="primary" aria-label="EyeReport">
              {citizen && (
                <>
                  <Link href="/dashboard">My reports</Link>
                  <Link href="/new">Send a report</Link>
                </>
              )}
            </nav>
            <div className="header-actions">
              {citizen ? (
                <form action={logout}>
                  <button className="btn btn-ghost btn-sm" type="submit">
                    Sign out
                  </button>
                </form>
              ) : (
                <>
                  <Link className="btn btn-ghost btn-sm" href="/login">
                    Sign in
                  </Link>
                  <Link className="btn btn-primary btn-sm" href="/join">
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <main id="main">{children}</main>

        <footer className="site">
          <div className="fdots" />
          <div className="wrap">
            <div className="footer-values" aria-hidden="true">
              PEOPLE <span>|</span> STORIES <span>|</span> ACCOUNTABILITY
            </div>
            <div className="footer-bottom">
              <span>© {new Date().getFullYear()} Eye Media Group · Lagos, Nigeria</span>
              <span>
                <Link href="/terms">Terms and privacy</Link> · <a href={EYE_TV}>Eye TV</a>
              </span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
