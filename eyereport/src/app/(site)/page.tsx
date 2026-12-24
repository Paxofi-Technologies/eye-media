import Link from 'next/link'
import { FeedList, placeOf, shortCategory } from '@/components/FeedList'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { publicFeed } from '@/lib/public-reports'
import { projectsVisible, ratingsVisible } from '@/lib/settings'

function Explore({ href, icon, title, text }: { href: string; icon: string; title: string; text: string }) {
  return (
    <li>
      <Link href={href}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
        <strong>{title}</strong>
        <span>{text}</span>
      </Link>
    </li>
  )
}

export default async function Home() {
  const [citizen, latest, showProjects, showRankings] = await Promise.all([getCurrentCitizen(), publicFeed({ page: 1 }), projectsVisible(), ratingsVisible()])
  // The newest reports with photos lead the page as a mosaic; the rest follow below.
  const withPhoto = latest.items.filter((r) => r.photo)
  const stories = withPhoto.slice(0, withPhoto.length >= 3 ? 3 : 1)
  const rest = latest.items.filter((r) => !stories.includes(r)).slice(0, 6)
  return (
    <>
      <section className={stories.length ? 'report-hero' : 'report-hero bare'}>
        <div className="wrap">
          <div>
            <p className="kicker">EyeReport by Eye Media Group</p>
            <h1>See something? Report it.</h1>
          </div>
          <div>
            <p>
              Accidents, flooding, crime, bad roads, failed public services, and your polling unit on election day. Our editors check every report before it is published, and your contact details are never made public.
            </p>
            <div className="action-row">
              {citizen ? (
                <>
                  <Link className="btn btn-primary btn-lg" href="/new">
                    Send a report
                  </Link>
                  <Link className="btn btn-ghost btn-lg" href="/dashboard">
                    Go to my reports
                  </Link>
                </>
              ) : (
                <>
                  <Link className="btn btn-primary btn-lg" href="/join">
                    Create an account to report
                  </Link>
                  <Link className="btn btn-ghost btn-lg" href="/login">
                    I have an account
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
      {stories.length > 0 && (
        <section className="wrap mosaic-wrap" aria-label="Top stories">
          <div className={stories.length === 3 ? 'mosaic' : 'mosaic single'}>
            {stories.map((r) => (
              <Link key={r.reference} className="story" href={`/r/${r.reference}`}>
                <img src={`/api/media/${r.photo}`} alt="" />
                <span className="feed-tag">{shortCategory(r.category)}</span>
                <span className="story-copy">
                  <strong>{r.title}</strong>
                  <span>{placeOf(r)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {rest.length > 0 && (
        <section className="wrap section-pad" aria-labelledby="latest">
          <div className="section-row">
            <h2 id="latest">Latest reports</h2>
            <Link href="/feed">All reports</Link>
          </div>
          <FeedList items={rest} />
        </section>
      )}
      <section className="wrap section-pad" style={rest.length ? { paddingTop: 0 } : undefined} aria-labelledby="explore">
        <div className="section-row">
          <h2 id="explore">Look closer to home</h2>
        </div>
        <ul className="explore">
          <Explore href="/councils" icon="M4 21V9l8-6 8 6v12M9 21v-7h6v7M3 21h18" title="Your local government" text="A page for each of the 774 LGAs" />
          <Explore href="/map" icon="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" title="Map of reports" text="What is happening, and where" />
          {showProjects && <Explore href="/projects" icon="M3 21h18M6 21V8h12v13M9 8V4h6v4M10 12h4M10 16h4" title="Government projects" text="Finished, stalled or never started" />}
          {showRankings && <Explore href="/rankings" icon="M5 21V11M12 21V4M19 21v-7M3 21h18" title="Rankings" text="How people rate their councils" />}
        </ul>
      </section>
      <section className="steps-band" aria-labelledby="how">
        <div className="wrap section-pad">
          <div className="section-row">
            <h2 id="how">How it works</h2>
          </div>
          <ol className="steps">
            <li>
              <h3>Create your account</h3>
              <p>Your name, phone number and email. We email you a code to confirm it is you.</p>
            </li>
            <li>
              <h3>Send your report</h3>
              <p>What happened, where and when, with photos or a short video if you have them.</p>
            </li>
            <li>
              <h3>Follow it</h3>
              <p>Sign in any time to see whether your report is under review, published or needs more information.</p>
            </li>
          </ol>
        </div>
      </section>
    </>
  )
}
