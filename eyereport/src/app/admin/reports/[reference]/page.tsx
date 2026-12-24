import type { Metadata } from 'next'
import { VideoPlayer } from '@/components/VideoPlayer'
import { videosFor } from '@/lib/videos'
import { formatDistance, isPreciseLocation, mapZoomFor } from '@/lib/location'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AUDIT_LABELS, recordAudit } from '@/lib/audit'
import { formatLagos, formatLagosDate } from '@/lib/format'
import { rejectedDeleteAfter } from '@/lib/retention'
import { availableActions, RULES, type ModerationAction } from '@/lib/moderation'
import { can } from '@/lib/rbac'
import { STATUS_LABEL } from '@/lib/report-validation'
import { staffReport } from '@/lib/staff-reports'
import { requireStaff } from '@/lib/staff-auth'
import { addNote, moderate, sendToEyeTv, setCouncil } from './actions'
import { handoffEnabled, handoffFor, STATUS_TEXT } from '@/lib/eyetv-handoff'
import { PUBLIC_STATUSES } from '@/lib/moderation'
import { councilLabel, councilPath, councilsIn, findCouncil } from '@/lib/councils'

export const metadata: Metadata = { title: 'Report' }

const MESSAGES: Record<string, { kind: 'success' | 'error'; text: string }> = {
  done: { kind: 'success', text: 'Done.' },
  done_no_mail: { kind: 'error', text: 'Done, but the email to the reporter could not be sent. They will still see it in their account.' },
  noted: { kind: 'success', text: 'Note added.' },
  changed: { kind: 'error', text: 'Someone else changed this report while you were looking at it. Check the latest status below and try again.' },
  forbidden: { kind: 'error', text: 'Your role does not allow that.' },
  wrong_status: { kind: 'error', text: 'That is not possible in the current status.' },
  missing_message: { kind: 'error', text: 'Write a message to the reporter.' },
  missing_duplicate: { kind: 'error', text: 'Enter the reference of the original report.' },
  bad_duplicate: { kind: 'error', text: 'No other report has that reference.' },
  missing_agency: { kind: 'error', text: 'Enter the agency the report was passed to.' },
  missing_note: { kind: 'error', text: 'Write the note first.' },
  council_set: { kind: 'success', text: 'Local government saved.' },
  missing_council: { kind: 'error', text: 'Choose a local government in the report’s state.' },
  unknown: { kind: 'error', text: 'Unknown action.' },
  eyetv_queued: { kind: 'success', text: 'The video is on its way to Eye TV.' },
  eyetv_requeued: { kind: 'success', text: 'Sending to Eye TV again.' },
  eyetv_exists: { kind: 'error', text: 'This report has already been sent to Eye TV.' },
  eyetv_no_video: { kind: 'error', text: 'This report has no usable video to send.' },
  eyetv_disabled: { kind: 'error', text: 'Sending to Eye TV is not set up yet (EYE_REPORT_WEBHOOK_SECRET and Mux).' },
  eyetv_not_public: { kind: 'error', text: 'Only published reports can be sent to Eye TV.' },
}

// Buttons that act at once; the others open a small form.
const BUTTON_CLASS: Partial<Record<ModerationAction, string>> = {
  start_review: 'btn-ghost',
  approve: 'btn-approve',
  publish: 'btn-approve',
  unpublish: 'btn-ghost',
  spam: 'btn-flag',
  resolve: 'btn-approve',
  reopen: 'btn-ghost',
}

const FORM_HELP: Partial<Record<ModerationAction, string>> = {
  request_info: 'The reporter sees this message and gets an email. They can reply from their account.',
  reject: 'The reporter sees this reason and gets an email. Be kind and specific.',
  duplicate: 'The reference of the report this one repeats, e.g. ER-7K4P2Q. The reporter is not emailed.',
  forward: 'e.g. LASTMA, FRSC, LAWMA, the local government. The reporter gets an email.',
  resolve: 'Optional: what was done. The reporter sees it.',
}

export default async function StaffReportPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ msg?: string; contact?: string }> }) {
  const { reference } = await params
  const me = await requireStaff('queue.view', `/admin/reports/${encodeURIComponent(reference)}`)
  if (!/^ER-[0-9A-Z]{6}$/.test(reference)) notFound()
  const report = await staffReport(reference)
  if (!report) notFound()
  const videos = (await videosFor({ reportIds: [report.id] })).get(report.id) ?? []
  const { msg, contact } = await searchParams
  const notice = msg ? MESSAGES[msg] : undefined
  const mayModerate = can(me.role, 'queue.moderate')
  const council = findCouncil(report.state, report.council)
  const actions = availableActions(report.status, (p) => can(me.role, p))
  const handoff = await handoffFor(report.id)
  const hasVideo = videos.some((v) => v.state !== 'errored')
  const mayPublish = can(me.role, 'report.publish')
  const canSendEyeTv = mayPublish && handoffEnabled() && hasVideo && PUBLIC_STATUSES.includes(report.status) && (!handoff || handoff.status === 'failed')

  // Contact details are shown only on request, and every look is logged (staff need them to verify, not to browse).
  const showContact = contact === '1' && mayModerate
  if (showContact) await recordAudit(me, 'report.contact_viewed', { type: 'report', id: report.id, label: `${reference} ${report.title}` })

  return (
    <>
      <p style={{ margin: '0 0 12px' }}>
        <Link className="back-link" href="/admin">← Review queue</Link>
      </p>
      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
          {notice.text}
        </div>
      )}

      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <p className="kicker mono">{report.reference}</p>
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

      {report.status === 'rejected' && (
        <div className="alert alert-info" data-testid="delete-date">
          Rejected reports are deleted a year after the decision. This one will be deleted, with its photos, videos and messages, on{' '}
          <strong>{formatLagosDate(rejectedDeleteAfter(report.reviewedAt ?? report.updatedAt))}</strong> unless it is reopened.
        </div>
      )}

      <div className="mod-grid">
        <div>
          <dl className="details" style={{ marginBottom: 20 }}>
            <div>
              <dt>When it happened</dt>
              <dd>{formatLagos(report.occurredAt)}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>
                {report.locationText}
                {report.area ? ` · ${report.area}` : ''}
                {report.pollingUnit ? ` · Polling unit: ${report.pollingUnit}` : ''}
              </dd>
            </div>
            <div>
              <dt>Local government</dt>
              <dd data-testid="staff-council">
                {council ? (
                  <a href={councilPath(council)} target="_blank" rel="noopener noreferrer">
                    {councilLabel(council)}, {report.state}
                  </a>
                ) : (
                  <span style={{ color: 'var(--warning-fg)' }}>Not set (sent before the council list existed)</span>
                )}
                {mayModerate && (
                  <details style={{ marginTop: 6 }} open={!council}>
                    <summary style={{ fontSize: '0.82rem', cursor: 'pointer' }}>{council ? 'Change' : 'Set it'}</summary>
                    <form action={setCouncil} style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                      <input type="hidden" name="reference" value={report.reference} />
                      <select className="input" name="council" defaultValue={council?.slug ?? ''} required aria-label="Local government" style={{ width: 'auto' }}>
                        <option value="" disabled>
                          Choose in {report.state}
                        </option>
                        {councilsIn(report.state).map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.kind === 'lga' ? c.name : councilLabel(c)}
                          </option>
                        ))}
                      </select>
                      <button className="btn btn-ghost btn-sm" type="submit">
                        Save
                      </button>
                    </form>
                  </details>
                )}
              </dd>
            </div>
            {report.latitude && report.longitude && (
              <div>
                <dt>Phone location (staff only)</dt>
                {isPreciseLocation(report.locationAccuracyM) ? (
                  <dd>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${report.latitude}&mlon=${report.longitude}#map=17/${report.latitude}/${report.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {report.latitude}, {report.longitude}
                    </a>
                    {` (within about ${formatDistance(report.locationAccuracyM!)})`}
                  </dd>
                ) : (
                  <dd>
                    Approximate area only
                    {report.locationAccuracyM ? `, within about ${formatDistance(report.locationAccuracyM)}` : ''}.{' '}
                    <a
                      href={`https://www.openstreetmap.org/#map=${mapZoomFor(report.locationAccuracyM)}/${report.latitude}/${report.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      See the area
                    </a>
                    <span style={{ color: 'var(--fg-lo)' }}> · The device guessed from its network, not GPS: rely on the address.</span>
                  </dd>
                )}
              </div>
            )}
            <div>
              <dt>Name when published</dt>
              <dd>{report.showName ? `${report.citizen.name} (they asked to be named)` : 'EyeReport citizen (anonymous)'}</dd>
            </div>
            <div>
              <dt>Sent</dt>
              <dd>{formatLagos(report.createdAt)}</dd>
            </div>
            {report.duplicateOf && (
              <div>
                <dt>Duplicate of</dt>
                <dd>
                  <Link href={`/admin/reports/${report.duplicateOf.reference}`}>
                    {report.duplicateOf.reference} · {report.duplicateOf.title}
                  </Link>
                </dd>
              </div>
            )}
            {report.agency && (
              <div>
                <dt>Passed to</dt>
                <dd>{report.agency}</dd>
              </div>
            )}
          </dl>

          <h2 className="related-head">What happened</h2>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} data-testid="description">
            {report.description}
          </p>

          {report.photos.length > 0 && (
            <div className="report-photos" data-testid="photos">
              {report.photos.map((p, i) => (
                <a key={p.id} href={`/api/media/${p.id}`} target="_blank" rel="noopener">
                  <img src={`/api/media/${p.id}`} alt={`Photo ${i + 1}`} loading="lazy" />
                </a>
              ))}
            </div>
          )}
          {videos.map((v) => (
            <VideoPlayer key={v.id} video={v} title={report.title} />
          ))}

          <h2 className="related-head">Conversation and notes</h2>
          {report.messages.length === 0 ? (
            <p className="lead">No messages yet.</p>
          ) : (
            <ol className="thread" data-testid="thread">
              {report.messages.map((m) => (
                <li key={m.id} className={m.internal ? 'internal' : m.author}>
                  <div className="who">
                    {m.author === 'citizen' ? 'Reporter' : m.internal ? `Internal note · ${m.staffName ?? 'staff'}` : `To reporter · ${m.staffName ?? 'staff'}`} ·{' '}
                    {formatLagos(m.createdAt)}
                  </div>
                  <div className="body">{m.body}</div>
                </li>
              ))}
            </ol>
          )}
          {mayModerate && (
            <form action={addNote} style={{ marginTop: 14 }}>
              <input type="hidden" name="reference" value={report.reference} />
              <div className="field">
                <label htmlFor="note">Internal note (staff only)</label>
                <textarea id="note" name="note" maxLength={2000} required placeholder="e.g. Called the reporter; confirmed with a second witness." />
              </div>
              <button className="btn btn-ghost btn-sm" type="submit">
                Add note
              </button>
            </form>
          )}
        </div>

        <aside>
          <div className="panel" data-testid="actions">
            <h2>Actions</h2>
            {actions.length === 0 && <p className="lead" style={{ margin: 0 }}>Nothing to do in this status{mayModerate ? '' : ' for your role'}.</p>}
            {actions.map((a) => {
              const rule = RULES[a]
              const hidden = (
                <>
                  <input type="hidden" name="reference" value={report.reference} />
                  <input type="hidden" name="seen" value={report.status} />
                  <input type="hidden" name="action" value={a} />
                </>
              )
              if (!rule.needs && a !== 'resolve') {
                return (
                  <form key={a} action={moderate}>
                    {hidden}
                    <button className={`btn ${BUTTON_CLASS[a] ?? 'btn-ghost'}`} type="submit" data-action={a}>
                      {rule.label}
                    </button>
                  </form>
                )
              }
              return (
                <details key={a}>
                  <summary>{rule.label}</summary>
                  <form action={moderate}>
                    {hidden}
                    {rule.needs === 'duplicateOf' ? (
                      <div className="field">
                        <label htmlFor={`f-${a}`}>Original report</label>
                        <input id={`f-${a}`} name="duplicateOf" required pattern="[Ee][Rr]-[0-9A-Za-z]{6}" placeholder="ER-…" />
                      </div>
                    ) : rule.needs === 'agency' ? (
                      <div className="field">
                        <label htmlFor={`f-${a}`}>Agency</label>
                        <input id={`f-${a}`} name="agency" required maxLength={120} />
                      </div>
                    ) : (
                      <div className="field">
                        <label htmlFor={`f-${a}`}>{a === 'resolve' ? 'Outcome (optional)' : 'Message to the reporter'}</label>
                        <textarea id={`f-${a}`} name="message" maxLength={500} required={rule.needs === 'message'} />
                      </div>
                    )}
                    <button className={`btn ${a === 'reject' ? 'btn-flag' : a === 'resolve' ? 'btn-approve' : 'btn-primary'}`} type="submit" data-action={a}>
                      {rule.label}
                    </button>
                    {FORM_HELP[a] && <p className="help">{FORM_HELP[a]}</p>}
                  </form>
                </details>
              )
            })}
          </div>

          {(handoff || canSendEyeTv) && (
            <div className="panel" id="eyetv" data-testid="eyetv">
              <h2>Eye TV</h2>
              {handoff ? (
                <dl className="details">
                  <div>
                    <dt>Status</dt>
                    <dd data-testid="eyetv-status" data-status={handoff.status}>
                      {STATUS_TEXT[handoff.status]}
                    </dd>
                  </div>
                  {handoff.eyeTvUrl && handoff.status === 'published' && (
                    <div>
                      <dt>On Eye TV</dt>
                      <dd>
                        <a href={handoff.eyeTvUrl} target="_blank" rel="noopener noreferrer">
                          Watch on Eye TV ↗
                        </a>
                      </dd>
                    </div>
                  )}
                  {handoff.lastError && (
                    <div>
                      <dt>{handoff.status === 'failed' ? 'Why' : 'Last problem'}</dt>
                      <dd data-testid="eyetv-error">{handoff.lastError}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Sent by</dt>
                    <dd>
                      {handoff.requestedByName} · {formatLagos(handoff.createdAt)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="lead" style={{ marginTop: 0 }}>
                  This report was published before videos went to Eye TV automatically.
                </p>
              )}
              {canSendEyeTv && (
                <form action={sendToEyeTv}>
                  <input type="hidden" name="reference" value={report.reference} />
                  <button className="btn btn-ghost btn-sm" type="submit" data-action="eyetv">
                    {handoff ? 'Send again' : 'Send to Eye TV'}
                  </button>
                </form>
              )}
              {handoff && ['sent', 'published'].includes(handoff.status) && !PUBLIC_STATUSES.includes(report.status) && (
                <p className="help">This report is no longer published here. Ask the Eye TV editors to take the video down if needed.</p>
              )}
            </div>
          )}

          <div className="panel" id="reporter">
            <h2>Reporter</h2>
            <dl className="details">
              <div>
                <dt>Name</dt>
                <dd>{report.citizen.name}</dd>
              </div>
              <div>
                <dt>Reports sent</dt>
                <dd>{report.reporterReportCount}</dd>
              </div>
              <div>
                <dt>Account since</dt>
                <dd>{formatLagos(report.citizen.createdAt)}</dd>
              </div>
              {showContact ? (
                <>
                  <div>
                    <dt>Phone</dt>
                    <dd data-testid="contact-phone">
                      <a href={`tel:${report.citizen.phone}`}>{report.citizen.phone}</a>
                    </dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${report.citizen.email}`}>{report.citizen.email}</a>
                    </dd>
                  </div>
                </>
              ) : (
                mayModerate && (
                  <form method="get" action={`/admin/reports/${report.reference}`}>
                    <input type="hidden" name="contact" value="1" />
                    <button className="btn btn-ghost btn-sm" type="submit">
                      Show phone and email
                    </button>
                    <p className="help">Only to check the report with the reporter. Each look is logged.</p>
                  </form>
                )
              )}
            </dl>
          </div>

          <div className="panel">
            <h2>History</h2>
            {report.history.length === 0 ? (
              <p className="lead" style={{ margin: 0 }}>No staff actions yet.</p>
            ) : (
              <ol className="history" data-testid="history">
                {report.history.map((h) => (
                  <li key={h.id}>
                    <strong>{AUDIT_LABELS[h.action] ?? h.action}</strong> · {h.actorName}
                    <br />
                    <span className="when">{formatLagos(h.createdAt)}</span>
                    {h.notes && <span className="note">{h.notes}</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </>
  )
}
