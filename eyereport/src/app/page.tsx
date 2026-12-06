import Link from 'next/link'
import { getCurrentCitizen } from '@/lib/citizen-auth'

export default async function Home() {
  const citizen = await getCurrentCitizen()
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
