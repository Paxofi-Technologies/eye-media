import Link from 'next/link'
import { Logo } from '@/components/Logo'
import { NavLink } from '@/components/NavLink'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { logout } from '@/app/actions'
import { SiteFooter } from '@/components/SiteFooter'
import { TabBar } from '@/components/TabBar'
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
            <NavLink href="/feed" also="/r">
              Reports
            </NavLink>
            <NavLink href="/map">Map</NavLink>
            <NavLink href="/councils">Local governments</NavLink>
            {showProjects && <NavLink href="/projects">Projects</NavLink>}
            {showRankings && <NavLink href="/rankings">Rankings</NavLink>}
            {citizen && (
              <NavLink href="/dashboard" also="/reports">
                My reports
              </NavLink>
            )}
          </nav>
          <div className="header-actions">
            {citizen ? (
              <>
                <form action={logout}>
                  <button className="btn btn-ghost btn-sm" type="submit">
                    Sign out
                  </button>
                </form>
                <Link className="btn btn-primary btn-sm" href="/new">
                  Send a report
                </Link>
              </>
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

      <SiteFooter showProjects={showProjects} showRankings={showRankings} />
      <TabBar signedIn={!!citizen} />
    </>
  )
}
