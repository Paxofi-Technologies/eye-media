import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCitizen } from '@/lib/citizen-auth'
import { formatLagos } from '@/lib/format'
import { STATUS_HELP, STATUS_LABEL } from '@/lib/report-validation'
import { myReport } from '@/lib/reports'

export const metadata: Metadata = { title: 'My report', robots: { index: false, follow: false } }

export default async function ReportPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { reference } = await params
  const me = await requireCitizen(`/reports/${encodeURIComponent(reference)}`)
  if (!/^ER-[0-9A-Z]{6}$/.test(reference)) notFound()
  const report = await myReport(me.id, reference)
  if (!report) notFound()
  const { sent } = await searchParams

  return (
    <div className="wrap narrow section-pad">
      <p style={{ margin: '0 0 16px' }}>
        <Link href="/dashboard">← My reports</Link>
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
            {report.category} · {report.state}
            {report.area ? `, ${report.area}` : ''}
          </p>
        </div>
        <span className={`status-chip ${report.status}`} data-testid="status">
          {STATUS_LABEL[report.status]}
        </span>
      </div>

      <div className="alert alert-info">
        {STATUS_HELP[report.status]}
        {report.statusMessage && (
          <>
            <br />
            <strong>Message from the editor:</strong> {report.statusMessage}
          </>
        )}
      </div>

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
            {report.latitude ? ' · Your location was shared with our editors' : ''}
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
    </div>
  )
}
