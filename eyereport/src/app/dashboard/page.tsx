import type { Metadata } from 'next'
import { requireCitizen } from '@/lib/citizen-auth'
import { formatPhone } from '@/lib/phone'

export const metadata: Metadata = { title: 'My reports', robots: { index: false, follow: false } }

export default async function Dashboard() {
  const me = await requireCitizen('/dashboard')
  const first = me.name.split(/\s+/)[0]
  return (
    <div className="wrap">
      <div className="dash-head">
        <div>
          <h1>Hello, {first}</h1>
          <p>Your reports and their progress. Every report is checked by our editors before it is published.</p>
        </div>
      </div>
      <div className="dash-grid">
        <section aria-labelledby="my-reports">
          <h2 id="my-reports" className="related-head">
            My reports
          </h2>
          <div className="empty" data-testid="no-reports">
            <h2>No reports yet</h2>
            <p>Reports you send will appear here with their status: submitted, under review, published or not published.</p>
          </div>
        </section>
        <aside className="form-card" aria-labelledby="my-account">
          <h2 id="my-account">My account</h2>
          <dl className="details">
            <div>
              <dt>Name</dt>
              <dd>{me.name}</dd>
            </div>
            <div>
              <dt>Phone (for signing in)</dt>
              <dd>{formatPhone(me.phone)}</dd>
            </div>
            <div>
              <dt>Email (for codes)</dt>
              <dd>{me.email}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  )
}
