import type { Metadata } from 'next'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videosFor } from '@/lib/videos'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { recordAudit } from '@/lib/audit'
import { councilLabel, councilPath, findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { contributors, staffProject } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_REF, PROJECT_TYPE_LABELS } from '@/lib/projects'
import { monthLabel } from '@/lib/ratings'
import { can } from '@/lib/rbac'
import { requireStaff } from '@/lib/staff-auth'
import { mergeProject, publishProject, rejectProject, reviewUpdate } from './actions'

export const metadata: Metadata = { title: 'Project' }

const MESSAGES: Record<string, { kind: 'success' | 'error'; text: string }> = {
  published: { kind: 'success', text: 'Published, with the evidence it was sent with.' },
  rejected: { kind: 'success', text: 'Not published. The citizen sees your reason in their account.' },
  unpublished: { kind: 'success', text: 'Taken down. The project page now shows “not found”.' },
  update_approved: { kind: 'success', text: 'Evidence approved. The project’s status follows the latest approved evidence.' },
  update_rejected: { kind: 'success', text: 'Evidence will not be shown.' },
  merged: { kind: 'success', text: 'Merged. The duplicate’s evidence is now on this project, and its address leads here.' },
  changed: { kind: 'error', text: 'Someone else dealt with this while you were looking. Check the latest state below.' },
  forbidden: { kind: 'error', text: 'Your role does not allow that.' },
  missing_reason: { kind: 'error', text: 'Give a reason; the citizen sees it.' },
  not_published: { kind: 'error', text: 'Publish the project first.' },
  bad_target: { kind: 'error', text: 'Choose another published project to merge into.' },
}

const REVIEW = { pending: 'Waiting for a check', published: 'Published', rejected: 'Not published', merged: 'Merged into another project' } as const
const UPDATE_REVIEW = { pending: 'Waiting', approved: 'Shown', rejected: 'Not shown' } as const

export default async function StaffProjectPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ msg?: string; who?: string }> }) {
  const { reference } = await params
  const me = await requireStaff('queue.view', `/admin/projects/${reference}`)
  if (!PROJECT_REF.test(reference)) notFound()
  const data = await staffProject(reference)
  if (!data) notFound()
  const { project: x, updates, mergedInto, others } = data
  const videos = await videosFor({ updateIds: updates.map((e) => e.id) })
  const { msg, who } = await searchParams
  const notice = msg ? MESSAGES[msg] : undefined
  const c = findCouncil(x.state, x.council)
  const mayModerate = can(me.role, 'queue.moderate')
  const mayPublish = can(me.role, 'report.publish')
  const people = who === '1' && mayModerate ? await contributors([x.citizenId, ...updates.map((e) => e.citizenId)]) : null
  if (people) await recordAudit(me, 'project.contributors_viewed', { type: 'project', id: x.id, label: `${x.reference} ${x.title}` })
  const person = (id: string) => {
    const p = people?.get(id)
    return p ? `${p.name} · ${p.phone} · ${p.email}` : null
  }

  return (
    <>
      <p style={{ margin: '0 0 12px' }}>
        <Link className="back-link" href="/admin/projects">← Projects</Link>
      </p>
      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
          {notice.text}
        </div>
      )}
      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <p className="kicker mono">{x.reference}</p>
          <h1>{x.title}</h1>
          <p>
            {PROJECT_TYPE_LABELS[x.type]} · {c ? councilLabel(c) : x.council}, {x.state}
          </p>
        </div>
        <span className={`status-chip ${x.review === 'published' ? 'published' : x.review === 'pending' ? 'submitted' : 'rejected'}`} data-testid="project-review">
          {REVIEW[x.review]}
        </span>
      </div>

      <div className="mod-grid">
        <div>
          {x.review === 'merged' && mergedInto && (
            <div className="alert alert-info">
              Merged into <Link href={`/admin/projects/${mergedInto}`}>{mergedInto}</Link>.
            </div>
          )}
          {x.reviewNote && x.review === 'rejected' && <div className="alert alert-info">Reason given: {x.reviewNote}</div>}
          <p style={{ whiteSpace: 'pre-wrap' }}>{x.description}</p>
          <dl className="details" style={{ marginBottom: 20 }}>
            <div>
              <dt>Where</dt>
              <dd>
                {x.locationText}
                {x.latitude != null && (
                  <>
                    {' '}
                    · <a href={`https://www.openstreetmap.org/?mlat=${x.latitude}&mlon=${x.longitude}#map=18/${x.latitude}/${x.longitude}`} target="_blank" rel="noopener noreferrer">exact spot</a> (±{x.locationAccuracyM} m)
                  </>
                )}
              </dd>
            </div>
            {c && (
              <div>
                <dt>Local government</dt>
                <dd>
                  <a href={councilPath(c)} target="_blank" rel="noopener noreferrer">
                    {councilLabel(c)}, {x.state}
                  </a>
                </dd>
              </div>
            )}
            <div>
              <dt>Contractor · budget · started</dt>
              <dd>
                {x.contractor ?? '–'} · {x.budget ?? '–'} · {x.startedOn ? monthLabel(x.startedOn) : '–'}
              </dd>
            </div>
            <div>
              <dt>Source of those details</dt>
              <dd>{x.source ?? '–'}</dd>
            </div>
            <div>
              <dt>Status now</dt>
              <dd data-testid="staff-progress">{x.progress ? `${PROGRESS_LABELS[x.progress]} (seen ${formatLagos(x.progressAt!)})` : 'No approved evidence'}</dd>
            </div>
            <div>
              <dt>Logged by</dt>
              <dd>{person(x.citizenId) ?? (mayModerate ? <Link href={`/admin/projects/${x.reference}?who=1`}>Show who sent this project and its evidence</Link> : 'A citizen')}</dd>
            </div>
          </dl>

          <h2 className="related-head">Evidence ({updates.length})</h2>
          <ol className="evidence" data-testid="staff-evidence">
            {updates.map((e) => (
              <li key={e.id} data-testid={`evidence-${e.review}`}>
                <p className="feed-meta">
                  <strong>{PROGRESS_LABELS[e.progress]}</strong>
                  <span>seen {formatLagos(e.observedAt)}</span>
                  <span>sent {formatLagos(e.createdAt)}</span>
                  <span className={`status-chip ${e.review === 'approved' ? 'published' : e.review === 'pending' ? 'submitted' : 'rejected'}`}>{UPDATE_REVIEW[e.review]}</span>
                </p>
                <p style={{ whiteSpace: 'pre-wrap' }}>{e.note}</p>
                {person(e.citizenId) && <p className="sub">By {person(e.citizenId)}</p>}
                {e.reviewNote && <p className="sub">Reason: {e.reviewNote}</p>}
                {e.photos.length > 0 && (
                  <div className="report-photos">
                    {e.photos.map((id, i) => (
                      <a key={id} href={`/api/media/${id}`} target="_blank" rel="noopener noreferrer">
                        <img src={`/api/media/${id}`} alt={`Photo ${i + 1}`} loading="lazy" />
                      </a>
                    ))}
                  </div>
                )}
                {(videos.get(e.id) ?? []).map((v) => (
                  <VideoPlayer key={v.id} video={v} title={x.title} />
                ))}
                {e.review === 'pending' && x.review === 'published' && (
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    {mayPublish && (
                      <form action={reviewUpdate}>
                        <input type="hidden" name="reference" value={x.reference} />
                        <input type="hidden" name="update" value={e.id} />
                        <button className="btn btn-primary btn-sm" name="decision" value="approve" type="submit" data-testid="approve-update">
                          Approve
                        </button>
                      </form>
                    )}
                    {mayModerate && (
                      <form action={reviewUpdate}>
                        <input type="hidden" name="reference" value={x.reference} />
                        <input type="hidden" name="update" value={e.id} />
                        <input className="input" name="reason" maxLength={500} placeholder="Reason (optional)" aria-label="Reason" style={{ width: 'auto' }} />
                        <button className="btn btn-ghost btn-sm" name="decision" value="reject" type="submit" data-testid="reject-update">
                          Do not show
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>

        <div>
          {x.review === 'pending' && (
            <div className="panel">
              <h2>Decide</h2>
              <p className="help" style={{ marginTop: 0, marginBottom: 10 }}>
                Check it is a real public project in the right local government, and that nothing in it names or exposes a private person.
              </p>
              {mayPublish && (
                <form action={publishProject}>
                  <input type="hidden" name="reference" value={x.reference} />
                  <button className="btn btn-primary" type="submit" data-testid="publish-project">
                    Publish
                  </button>
                </form>
              )}
              {mayModerate && (
                <details>
                  <summary>Do not publish</summary>
                  <form action={rejectProject}>
                    <input type="hidden" name="reference" value={x.reference} />
                    <div className="field">
                      <label htmlFor="reason">Reason (the citizen sees this)</label>
                      <textarea id="reason" name="reason" maxLength={500} required />
                    </div>
                    <button className="btn btn-ghost" type="submit">
                      Do not publish
                    </button>
                  </form>
                </details>
              )}
            </div>
          )}
          {(x.review === 'pending' || x.review === 'published') && mayPublish && (
            <div className="panel">
              <h2>Duplicate?</h2>
              {others.length ? (
                <form action={mergeProject} data-testid="merge-form">
                  <input type="hidden" name="reference" value={x.reference} />
                  <div className="field">
                    <label htmlFor="target">Merge into this published project in {c?.name ?? x.council}</label>
                    <select className="input" id="target" name="target" required defaultValue="">
                      <option value="" disabled>
                        Choose the original
                      </option>
                      {others.map((o) => (
                        <option key={o.reference} value={o.reference}>
                          {o.reference} {o.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn btn-ghost" type="submit">
                    Merge
                  </button>
                  <p className="help">All evidence moves to the original, keeping its checks. This one&apos;s address will lead there.</p>
                </form>
              ) : (
                <p className="help">No other published project in this local government to merge into.</p>
              )}
            </div>
          )}
          {x.review === 'published' && mayPublish && (
            <div className="panel">
              <h2>Take down</h2>
              <form action={rejectProject}>
                <input type="hidden" name="reference" value={x.reference} />
                <input type="hidden" name="unpublish" value="1" />
                <div className="field">
                  <label htmlFor="down-reason">Reason (logged; the citizen sees it)</label>
                  <textarea id="down-reason" name="reason" maxLength={500} required />
                </div>
                <button className="btn btn-ghost" type="submit">
                  Unpublish
                </button>
              </form>
            </div>
          )}
          {x.review === 'published' && (
            <p>
              <a href={`/projects/${x.reference}`} target="_blank" rel="noopener noreferrer">
                Open the public page
              </a>
            </p>
          )}
        </div>
      </div>
    </>
  )
}
