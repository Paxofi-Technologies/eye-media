import type { Metadata } from 'next'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videosFor } from '@/lib/videos'
import { eyeTvLinkFor } from '@/lib/eyetv-handoff'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { placeOf } from '@/components/FeedList'
import { councilLabel, councilPath, findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { publicReport } from '@/lib/public-reports'
import { STATUS_LABEL } from '@/lib/report-validation'

const REFERENCE = /^ER-[0-9A-Z]{6}$/

async function load(reference: string) {
  return REFERENCE.test(reference) ? publicReport(reference) : null
}

export async function generateMetadata({ params }: { params: Promise<{ reference: string }> }): Promise<Metadata> {
  const report = await load((await params).reference)
  if (!report) return { title: 'Report not found' }
  return { title: report.title, description: report.description.slice(0, 160) }
}

/** A public report: Published, Forwarded or Resolved. Anything else is "not found", so references reveal nothing. */
export default async function PublicReportPage({ params }: { params: Promise<{ reference: string }> }) {
  const report = await load((await params).reference)
  if (!report) notFound()
  const council = findCouncil(report.state, report.council)
  // The public only sees videos that are ready (D42).
  const videos = ((await videosFor({ reportIds: [report.id] })).get(report.id) ?? []).filter((v) => v.state === 'ready')
  const eyeTv = videos.length ? await eyeTvLinkFor(report.id) : null
  return (
    <article className="wrap narrow section-pad" data-testid="public-report">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href="/feed">← All reports</Link>
      </p>
      <p className="kicker">{report.category}</p>
      <h1 className="public-title">{report.title}</h1>
      <p className="feed-meta" style={{ marginBottom: 20 }}>
        <span>{placeOf(report)}</span>
        <span>By {report.byline}</span>
        <span>{report.reference}</span>
      </p>

      {report.status !== 'published' && (
        <div className="alert alert-success" data-testid="public-status">
          {report.status === 'forwarded'
            ? `${STATUS_LABEL.forwarded}${report.agency ? `: ${report.agency}` : ''}.`
            : 'Resolved: the problem in this report has been dealt with.'}
        </div>
      )}

      <p className="lede">{report.description}</p>

      {report.photos.length > 0 && (
        <div className="report-photos">
          {report.photos.map((id, i) => (
            <img key={id} src={`/api/media/${id}`} alt={`Photo ${i + 1} from the reporter`} loading="lazy" />
          ))}
        </div>
      )}
      {videos.map((v) => (
        <VideoPlayer key={v.id} video={v} title={report.title} />
      ))}
      {eyeTv && (
        <p data-testid="eyetv-link">
          <a href={eyeTv} target="_blank" rel="noopener">
            Watch on Eye TV ↗
          </a>
        </p>
      )}

      <dl className="details" style={{ marginTop: 20 }}>
        <div>
          <dt>When it happened</dt>
          <dd>{formatLagos(report.occurredAt)}</dd>
        </div>
        {council && (
          <div>
            <dt>Local government</dt>
            <dd>
              <Link href={councilPath(council)}>{councilLabel(council)}</Link>, {report.state}
            </dd>
          </div>
        )}
        {report.pollingUnit && (
          <div>
            <dt>Polling unit</dt>
            <dd>{report.pollingUnit}</dd>
          </div>
        )}
      </dl>
      <p className="field-hint" style={{ marginTop: 24 }}>
        Sent by a member of the public and checked by EyeReport editors before publication.
      </p>
    </article>
  )
}
