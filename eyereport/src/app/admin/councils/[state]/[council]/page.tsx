import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CouncilFigures } from '@/components/CouncilFigures'
import { FACT_LABELS, describePeriod, formatDate, formatFact } from '@/lib/council-facts'
import { factHistory } from '@/lib/council-facts-data'
import { councilLabel, councilPath, findCouncil, stateBySlug } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { toLagosLocal } from '@/lib/report-validation'
import { requireStaff } from '@/lib/staff-auth'
import { withdraw } from '../../actions'
import { FactForm } from '../../Forms'

export const metadata: Metadata = { title: 'Council figures' }

const MESSAGES: Record<string, { kind: 'success' | 'error'; text: string }> = {
  withdrawn: { kind: 'success', text: 'Withdrawn. It no longer shows publicly; the history keeps it with your reason.' },
  missing_reason: { kind: 'error', text: 'Give a reason for withdrawing it.' },
  gone: { kind: 'error', text: 'That figure was already withdrawn.' },
}

export default async function CouncilFiguresEditPage({ params, searchParams }: { params: Promise<{ state: string; council: string }>; searchParams: Promise<{ msg?: string }> }) {
  const p = await params
  await requireStaff('directory.edit', `/admin/councils/${p.state}/${p.council}`)
  const s = stateBySlug(p.state)
  const c = s ? findCouncil(s.state, p.council) : null
  if (!c) notFound()
  const { msg } = await searchParams
  const notice = msg ? MESSAGES[msg] : undefined
  const history = await factHistory(c.state, c.slug)
  const today = toLagosLocal(new Date()).slice(0, 10)
  return (
    <>
      <p style={{ margin: '0 0 12px' }}>
        <Link className="back-link" href={`/admin/councils?state=${c.stateSlug}`}>← {c.state}</Link>
      </p>
      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
          {notice.text}
        </div>
      )}
      <h1>{councilLabel(c)}</h1>
      <p className="lead">
        {c.state} · <a href={councilPath(c)} target="_blank" rel="noopener noreferrer">Public page</a>
      </p>
      <div className="mod-grid">
        <div>
          <h2 className="related-head">Shown publicly now</h2>
          <CouncilFigures council={c} />
          <h2 className="related-head" style={{ marginTop: 24 }}>
            Everything entered ({history.length})
          </h2>
          {history.length ? (
            <div className="table-wrap">
              <table className="data" data-testid="fact-history">
                <thead>
                  <tr>
                    <th>Figure</th>
                    <th>Source</th>
                    <th>Entered</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((r) => (
                    <tr key={r.id} className={r.withdrawnAt ? 'inactive' : undefined}>
                      <td>
                        {FACT_LABELS[r.kind]}
                        {r.period ? ` (${describePeriod(r.period)})` : ''}
                        <div>
                          <strong>{formatFact(r.kind, r.value)}</strong>
                        </div>
                        <div className="sub">as of {formatDate(r.asOf)}</div>
                      </td>
                      <td>
                        {r.source}
                        {r.sourceUrl && (
                          <div className="sub">
                            <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                              {r.sourceUrl.slice(0, 60)}
                            </a>
                          </div>
                        )}
                      </td>
                      <td>
                        {formatLagos(r.createdAt)}
                        <div className="sub">{r.createdByName}</div>
                        {r.withdrawnAt ? (
                          <div className="sub" data-testid="withdrawn">
                            Withdrawn {formatLagos(r.withdrawnAt)}: {r.withdrawnReason}
                          </div>
                        ) : (
                          <details>
                            <summary className="sub" style={{ cursor: 'pointer' }}>
                              Withdraw
                            </summary>
                            <form action={withdraw} className="row-actions" style={{ marginTop: 6 }}>
                              <input type="hidden" name="stateSlug" value={c.stateSlug} />
                              <input type="hidden" name="council" value={c.slug} />
                              <input type="hidden" name="id" value={r.id} />
                              <input className="input" name="reason" required maxLength={300} placeholder="Why (e.g. wrong month)" aria-label="Reason" />
                              <button className="btn btn-ghost btn-sm" type="submit">
                                Withdraw
                              </button>
                            </form>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="lead">Nothing entered yet.</p>
          )}
        </div>
        <div className="panel">
          <h2>Add a figure</h2>
          <p className="help" style={{ marginTop: 0, marginBottom: 10 }}>
            A new figure does not replace the old one in the history: the newest by date is shown. To fix a mistake, add the right figure and withdraw
            the wrong one.
          </p>
          <FactForm stateSlug={c.stateSlug} council={c.slug} today={today} />
        </div>
      </div>
    </>
  )
}
