import Link from 'next/link'

// The sister platforms of Eye Media Group, each on its own address (decision D30).
const EYE_TV = process.env.EYE_TV_URL?.trim() || 'https://webtv.eyemedia.ng'

export function SiteFooter() {
  return (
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
  )
}
