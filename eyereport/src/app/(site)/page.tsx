import Link from 'next/link'
import { FeedList } from '@/components/FeedList'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { publicFeed } from '@/lib/public-reports'

export default async function Home() {
  const [citizen, latest] = await Promise.all([getCurrentCitizen(), publicFeed({ page: 1 })])
  return (
    <>
      <section className="report-hero">
        <div className="wrap">
          <p className="kicker">EyeReport by Eye Media Group</p>
          <h1>See something? Report it.</h1>
          <p>
            Tell us what is happening where you live: an accident, flooding, crime, a bad road, a public service that has failed, and on election day, your polling unit. Add photos or a short video. Our editors check every
            report before it is published, and your contact details are never made public.
          </p>
          <div className="action-row">
            {citizen ? (
              <Link className="btn btn-primary" href="/dashboard">
                Go to my reports
              </Link>
            ) : (
              <>
                <Link className="btn btn-primary" href="/join">
                  Create an account to report
                </Link>
                <Link className="btn btn-ghost" href="/login">
                  I have an account
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
      {latest.items.length > 0 && (
        <section className="wrap section-pad" aria-labelledby="latest">
          <div className="dash-head" style={{ paddingTop: 0 }}>
            <h2 id="latest" className="related-head" style={{ margin: 0 }}>
              Latest reports
            </h2>
            <Link href="/feed">All reports →</Link>
          </div>
          <FeedList items={latest.items.slice(0, 5)} />
          <p style={{ marginTop: 16 }}>
            <Link href="/councils">Find your local government</Link> · <Link href="/map">See the map</Link>
          </p>
        </section>
      )}
      <section className="wrap section-pad">
        <ol className="steps">
          <li>
            <h2>Create your account</h2>
            <p>Your name, phone number and email. We email you a code to confirm it is you.</p>
          </li>
          <li>
            <h2>Send your report</h2>
            <p>What happened, where and when, with photos or a short video if you have them.</p>
          </li>
          <li>
            <h2>Follow it</h2>
            <p>Sign in any time to see whether your report is under review, published or needs more information.</p>
          </li>
        </ol>
      </section>
    </>
  )
}
