import type { Metadata } from 'next'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videosFor } from '@/lib/videos'
import { eyeTvLinkFor } from '@/lib/eyetv-handoff'
import { isPreciseLocation } from '@/lib/location'
import { placeOf } from '@/components/FeedList'
import { PUBLIC_STATUSES } from '@/lib/moderation'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCitizen } from '@/lib/citizen-auth'
import { formatLagos, formatLagosDate } from '@/lib/format'
import { rejectedDeleteAfter } from '@/lib/retention'
import { STATUS_HELP, STATUS_LABEL } from '@/lib/report-validation'
import { myReport } from '@/lib/reports'
import { citizenMessages } from '@/lib/staff-reports'
import { replyToEditor } from './actions'

export const metadata: Metadata = { title: 'My report', robots: { index: false, follow: false } }

export default async function ReportPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ sent?: string; reply?: string }> }) {
  const { reference } = await params
  const me = await requireCitizen(`/reports/${encodeURIComponent(reference)}`)
  if (!/^ER-[0-9A-Z]{6}$/.test(reference)) notFound()
  const report = await myReport(me.id, reference)
  if (!report) notFound()
  const videos = (await videosFor({ reportIds: [report.id] })).get(report.id) ?? []
  const eyeTv = PUBLIC_STATUSES.includes(report.status) && videos.length ? await eyeTvLinkFor(report.id) : null
  const { sent, reply } = await searchParams
  const messages = await citizenMessages(report.id)
  const REPLY: Record<string, [string, string]> = {
    sent: ['success', 'Thank you. Your reply has been sent to the editor.'],
    empty: ['error', 'Write your reply first.'],
    too_many: ['error', 'You have sent many replies. Please wait an hour.'],
    closed: ['error', 'This report is no longer waiting for details from you.'],
  }
  const replyNotice = reply ? REPLY[reply] : undefined

  return (
    <div className="wrap narrow section-pad">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href="/dashboard">← My reports</Link>
      </p>
      {sent === '1' && (
        <div className="alert alert-success" role="status" data-testid="sent">
          Thank you. Your report has been sent. Your reference is <strong>{report.reference}</strong>. Quote it if you contact us.
        </div>
      )}
      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <p className="kicker">{report.reference}</p>
          <h1>{report.title}</h1>
          <p>
            {report.category} · {placeOf(report)}
          </p>
          {PUBLIC_STATUSES.includes(report.status) && (
            <p>
              <Link href={`/r/${report.reference}`}>See the public page →</Link>
            </p>
          )}
        </div>
        <span className={`status-chip ${report.status}`} data-testid="status">
          {STATUS_LABEL[report.status]}
        </span>
      </div>

      <div className="alert alert-info" data-testid="status-help">
        {STATUS_HELP[report.status]}
        {report.status === 'rejected' && (
          <span data-testid="delete-date"> It will be deleted, with its photos and videos, on {formatLagosDate(rejectedDeleteAfter(report.reviewedAt ?? report.updatedAt))}.</span>
        )}
        {report.statusMessage && messages.length === 0 && (
          <>
            <br />
            <strong>Message from the editor:</strong> {report.statusMessage}
          </>
        )}
      </div>

      {replyNotice && (
        <div className={`alert alert-${replyNotice[0]}`} role={replyNotice[0] === 'error' ? 'alert' : 'status'} data-testid="reply-notice">
          {replyNotice[1]}
        </div>
      )}

      {messages.length > 0 && (
        <section aria-label="Messages" style={{ marginBottom: 20 }}>
          <h2 className="related-head">Messages</h2>
          <ol className="thread" data-testid="messages">
            {messages.map((m) => (
              <li key={m.id} className={m.author}>
                <div className="who">
                  {m.author === 'citizen' ? 'You' : 'EyeReport editor'} · {formatLagos(m.createdAt)}
                </div>
                <div className="body">{m.body}</div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {report.status === 'needs_info' && (
        <form action={replyToEditor} id="reply" className="form-card" style={{ marginBottom: 24 }}>
          <input type="hidden" name="reference" value={report.reference} />
          <div className="field">
            <label htmlFor="reply-text">Your reply to the editor</label>
            <textarea id="reply-text" name="reply" required maxLength={2000} placeholder="Answer the editor's questions. Do not include other people's phone numbers or addresses." />
          </div>
          <button className="btn btn-primary" type="submit">
            Send reply
          </button>
        </form>
      )}

      <dl className="details" style={{ marginBottom: 20 }}>
        <div>
          <dt>When it happened</dt>
          <dd>{formatLagos(report.occurredAt)}</dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>
            {report.locationText}
            {report.pollingUnit ? ` · Polling unit: ${report.pollingUnit}` : ''}
            {report.latitude
              ? isPreciseLocation(report.locationAccuracyM)
                ? ' · Your location was shared with our editors'
                : ' · Your approximate area was shared with our editors'
              : ''}
          </dd>
        </div>
        <div>
          <dt>Name when published</dt>
          <dd>{report.showName ? 'Your name' : 'EyeReport citizen'}</dd>
        </div>
        <div>
          <dt>Sent</dt>
          <dd>{formatLagos(report.createdAt)}</dd>
        </div>
      </dl>

      <h2 className="related-head">What happened</h2>
      <p style={{ whiteSpace: 'pre-wrap' }}>{report.description}</p>

      {report.photos.length > 0 && (
        <div className="report-photos" data-testid="photos">
          {report.photos.map((p, i) => (
            <img key={p.id} src={`/api/media/${p.id}`} alt={`Photo ${i + 1} of your report`} loading="lazy" />
          ))}
        </div>
      )}
      {videos.map((v) => (
        <VideoPlayer key={v.id} video={v} title={report.title} />
      ))}
      {eyeTv && (
        <div className="alert alert-success" data-testid="eyetv-link" style={{ marginTop: 16 }}>
          Your video is on Eye TV.{' '}
          <a href={eyeTv} target="_blank" rel="noopener">
            Watch it on Eye TV ↗
          </a>
        </div>
      )}
    </div>
  )
}
