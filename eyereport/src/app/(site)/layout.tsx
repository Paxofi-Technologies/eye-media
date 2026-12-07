import Link from 'next/link'
import { Logo } from '@/components/Logo'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { logout } from '@/app/actions'
import { SiteFooter } from '@/components/SiteFooter'
import { projectsVisible, ratingsVisible } from '@/lib/settings'

/** The citizen side of EyeReport: header with their account links. Staff pages (/admin) have their own. */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [citizen, showRankings, showProjects] = await Promise.all([getCurrentCitizen(), ratingsVisible(), projectsVisible()])
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site">
        <div className="header-row">
          <Logo href="/" sub="REPORT" label="EyeReport home" />
          <nav className="primary" aria-label="EyeReport">
            <Link href="/feed">Reports</Link>
            <Link href="/map">Map</Link>
            <Link href="/councils">Local governments</Link>
            {showProjects && <Link href="/projects">Projects</Link>}
            {showRankings && <Link href="/rankings">Rankings</Link>}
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

      <SiteFooter />
    </>
  )
}
