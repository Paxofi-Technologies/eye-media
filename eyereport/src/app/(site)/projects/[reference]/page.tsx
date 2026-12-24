import type { Metadata } from 'next'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videosFor } from '@/lib/videos'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { ProgressBadge } from '@/components/ProjectList'
import { councilLabel, councilPath, findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { publicProject } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_REF, PROJECT_TYPE_LABELS } from '@/lib/projects'
import { monthLabel } from '@/lib/ratings'
import { projectsVisible } from '@/lib/settings'

async function load(reference: string) {
  if (!PROJECT_REF.test(reference) || !(await projectsVisible())) return null
  return publicProject(reference)
}

export async function generateMetadata({ params }: { params: Promise<{ reference: string }> }): Promise<Metadata> {
  const found = await load((await params).reference)
  if (!found || 'mergedInto' in found) return { title: 'Project not found' }
  return { title: found.project.title, description: found.project.description.slice(0, 160) }
}

/**
 * A published government project (SRS FR-17, D40): what was promised, its current status from the latest checked
 * evidence, and every checked update, newest first. A merged duplicate sends visitors on to the project it joined.
 */
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { reference } = await params
  const found = await load(reference)
  if (!found) notFound()
  if ('mergedInto' in found) permanentRedirect(`/projects/${found.mergedInto}`)
  const { project: x, updates } = found
  const videos = await videosFor({ updateIds: updates.map((e) => e.id) })
  const c = findCouncil(x.state, x.council)
  const { msg } = await searchParams
  const lat = x.latitude != null && (x.locationAccuracyM ?? Infinity) <= 1000 ? Number(x.latitude).toFixed(3) : null
  const lng = lat ? Number(x.longitude).toFixed(3) : null

  return (
    <article className="wrap narrow section-pad" data-testid="public-project">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href="/projects">← All projects</Link>
      </p>
      {msg === 'update_sent' && (
        <div className="alert alert-success" role="status" data-testid="notice">
          Thank you. Your update is with our team and appears here once they have checked it.
        </div>
      )}
      <p className="kicker">{PROJECT_TYPE_LABELS[x.type]}</p>
      <h1 className="public-title">{x.title}</h1>
      <p className="feed-meta" style={{ marginBottom: 20 }}>
        <ProgressBadge progress={x.progress} />
        {x.progressAt && <span>as seen on {formatLagos(x.progressAt)}</span>}
        <span>{x.reference}</span>
      </p>
      <p className="lede">{x.description}</p>

      <dl className="details" style={{ marginTop: 20 }}>
        <div>
          <dt>Where</dt>
          <dd>
            {x.locationText}
            {lat && (
              <>
                {' '}
                (
                <a href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`} rel="noopener noreferrer" target="_blank">
                  map
                </a>
                )
              </>
            )}
          </dd>
        </div>
        {c && (
          <div>
            <dt>Local government</dt>
            <dd>
              <Link href={councilPath(c)}>{councilLabel(c)}</Link>, {x.state}
            </dd>
          </div>
        )}
        {x.contractor && (
          <div>
            <dt>Contractor</dt>
            <dd>{x.contractor}</dd>
          </div>
        )}
        {x.budget && (
          <div>
            <dt>Budget</dt>
            <dd>{x.budget}</dd>
          </div>
        )}
        {x.startedOn && (
          <div>
            <dt>Started or announced</dt>
            <dd>{monthLabel(x.startedOn)}</dd>
          </div>
        )}
        {x.source && (
          <div>
            <dt>Source of these details</dt>
            <dd>{x.source}</dd>
          </div>
        )}
      </dl>

      <div className="council-actions">
        <Link className="btn btn-primary btn-sm" href={`/projects/${x.reference}/update`} data-testid="update-link">
          Send an update
        </Link>
      </div>

      <h2 className="related-head">Evidence, newest first</h2>
      <ol className="evidence" data-testid="evidence">
        {updates.map((e) => (
          <li key={e.id}>
            <p className="feed-meta">
              <ProgressBadge progress={e.progress} />
              <span>Seen {formatLagos(e.observedAt)}</span>
            </p>
            <p style={{ whiteSpace: 'pre-wrap' }}>{e.note}</p>
            {e.photos.length > 0 && (
              <div className="report-photos">
                {e.photos.map((id, i) => (
                  <img key={id} src={`/api/media/${id}`} alt={`Photo ${i + 1}: ${PROGRESS_LABELS[e.progress]}`} loading="lazy" />
                ))}
              </div>
            )}
            {(videos.get(e.id) ?? [])
              .filter((v) => v.state === 'ready')
              .map((v) => (
                <VideoPlayer key={v.id} video={v} title={x.title} />
              ))}
          </li>
        ))}
      </ol>
      <p className="field-hint" style={{ marginTop: 24 }}>
        Logged and updated by members of the public, without their names, and checked by EyeReport editors before each part appears. The status is
        what the latest checked evidence shows, not an official finding.
      </p>
    </article>
  )
}
