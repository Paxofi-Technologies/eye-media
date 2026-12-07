import type { Metadata } from 'next'
import Link from 'next/link'
import { requireCitizen } from '@/lib/citizen-auth'
import { formatLagos } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { STATUS_LABEL } from '@/lib/report-validation'
import { myReports } from '@/lib/reports'
import { myProjectActivity } from '@/lib/project-data'
import { PROGRESS_LABELS } from '@/lib/projects'

const REVIEW_LABEL = { pending: 'Being checked', approved: 'Published', rejected: 'Not published' } as const

export const metadata: Metadata = { title: 'My reports', robots: { index: false, follow: false } }

export default async function Dashboard() {
  const me = await requireCitizen('/dashboard')
  const [reports, projectActivity] = await Promise.all([myReports(me.id), myProjectActivity(me.id)])
  const first = me.name.split(/\s+/)[0]
  return (
    <div className="wrap">
      <div className="dash-head">
        <div>
          <h1>Hello, {first}</h1>
          <p>Your reports and their progress. Every report is checked by our editors before it is published.</p>
        </div>
        <Link className="btn btn-primary" href="/new">
          Send a report
        </Link>
      </div>
      <div className="dash-grid">
        <section aria-labelledby="my-reports">
          <h2 id="my-reports" className="related-head">
            My reports{reports.length ? ` (${reports.length})` : ''}
          </h2>
          {reports.length === 0 ? (
            <div className="empty" data-testid="no-reports">
              <h2>No reports yet</h2>
              <p>Reports you send will appear here with their status: submitted, under review, published or not published.</p>
            </div>
          ) : (
            <ul className="report-list" data-testid="report-list">
              {reports.map((r) => (
                <li key={r.reference}>
                  <Link href={`/reports/${r.reference}`}>
                    <div className="row">
                      <h3>{r.title}</h3>
                      <span className={`status-chip ${r.status}`}>{STATUS_LABEL[r.status]}</span>
                    </div>
                    <div className="meta">
                      {r.reference} · {r.category} · {r.state} · sent {formatLagos(r.createdAt)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {projectActivity.length > 0 && (
            <>
              <h2 className="related-head" style={{ marginTop: 28 }}>
                My project evidence
              </h2>
              <ul className="report-list" data-testid="my-projects">
                {projectActivity.map((a, i) => {
                  const shown = a.projectReview === 'published' && a.review === 'approved'
                  const label = a.projectReview === 'rejected' ? 'Not published' : a.projectReview === 'pending' ? 'Being checked' : REVIEW_LABEL[a.review]
                  const body = (
                    <>
                      <div className="row">
                        <h3>{a.title}</h3>
                        <span className={`status-chip ${shown ? 'published' : a.review === 'rejected' || a.projectReview === 'rejected' ? 'rejected' : 'submitted'}`}>{label}</span>
                      </div>
                      <div className="meta">
                        {a.reference} · {PROGRESS_LABELS[a.progress]} · sent {formatLagos(a.createdAt)}
                        {a.projectReview === 'rejected' ? a.projectNote && ` · ${a.projectNote}` : a.review === 'rejected' && a.reviewNote && ` · ${a.reviewNote}`}
                      </div>
                    </>
                  )
                  return <li key={`${a.reference}-${i}`}>{a.projectReview === 'published' || a.projectReview === 'merged' ? <Link href={`/projects/${a.reference}`}>{body}</Link> : <div className="report-list-item">{body}</div>}</li>
                })}
              </ul>
            </>
          )}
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
