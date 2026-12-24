import Link from 'next/link'
import { Logo } from '@/components/Logo'

// The sister platforms of Eye Media Group, each on its own address (decision D30).
const EYE_TV = process.env.EYE_TV_URL?.trim() || 'https://webtv.eyemedia.ng'

export function SiteFooter({ showProjects, showRankings }: { showProjects: boolean; showRankings: boolean }) {
  return (
    <footer className="site">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <Logo href="/" sub="REPORT" label="EyeReport home" />
            <p>People, stories, accountability. Reports from communities across Nigeria, checked by editors before publication.</p>
          </div>
          <div>
            <h2>Explore</h2>
            <ul>
              <li>
                <Link href="/feed">Latest reports</Link>
              </li>
              <li>
                <Link href="/map">Map of reports</Link>
              </li>
              <li>
                <Link href="/councils">Local governments</Link>
              </li>
              {showProjects && (
                <li>
                  <Link href="/projects">Government projects</Link>
                </li>
              )}
              {showRankings && (
                <li>
                  <Link href="/rankings">Rankings</Link>
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2>Take part</h2>
            <ul>
              <li>
                <Link href="/new">Send a report</Link>
              </li>
              <li>
                <Link href="/dashboard">My reports</Link>
              </li>
            </ul>
          </div>
          <div>
            <h2>Eye Media Group</h2>
            <ul>
              <li>
                <a href={EYE_TV}>Eye TV</a>
              </li>
              <li>
                <Link href="/terms">Terms and privacy</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Eye Media Group</span>
          <span>Lagos, Nigeria</span>
        </div>
      </div>
    </footer>
  )
}
