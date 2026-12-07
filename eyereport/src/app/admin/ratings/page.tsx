import type { Metadata } from 'next'
import Link from 'next/link'
import { eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { councilPath, findCouncil } from '@/lib/councils'
import { pendingComments } from '@/lib/council-ratings'
import { formatLagos } from '@/lib/format'
import { AREAS, formatScore, monthLabel } from '@/lib/ratings'
import { getSettings } from '@/lib/settings'
import { requireStaff } from '@/lib/staff-auth'
import { moderateComment } from './actions'

export const metadata: Metadata = { title: 'Rating comments' }

const MESSAGES: Record<string, { kind: 'success' | 'error'; text: string }> = {
  approved: { kind: 'success', text: 'Comment approved. It now shows on the local government’s page, without a name.' },
  rejected: { kind: 'success', text: 'Comment will not be shown. The rating itself still counts.' },
  changed: { kind: 'error', text: 'The comment was changed or already dealt with while you were looking. Check the list again.' },
  gone: { kind: 'error', text: 'That rating no longer exists.' },
  forbidden: { kind: 'error', text: 'Your role does not allow that.' },
  unknown: { kind: 'error', text: 'Unknown action.' },
}

/** The queue of rating comments waiting for a check before they are shown (D39). */
export default async function RatingCommentsPage({ searchParams }: { searchParams: Promise<{ msg?: string; who?: string }> }) {
  const me = await requireStaff('queue.moderate', '/admin/ratings')
  const { msg, who } = await searchParams
  const notice = msg ? MESSAGES[msg] : undefined
  const [rows, settings] = await Promise.all([pendingComments(), getSettings()])
  let rater: { id: string; name: string; phone: string; email: string } | null = null
  const whoRow = who ? rows.find((r) => r.id === who) : undefined
  if (whoRow) {
    const [r] = await db
      .select({ name: schema.citizens.name, phone: schema.citizens.phone, email: schema.citizens.email })
      .from(schema.councilRatings)
      .innerJoin(schema.citizens, eq(schema.citizens.id, schema.councilRatings.citizenId))
      .where(eq(schema.councilRatings.id, whoRow.id))
      .limit(1)
    if (r) {
      rater = { id: whoRow.id, ...r }
      const c = findCouncil(whoRow.state, whoRow.council)
      await recordAudit(me, 'rating.rater_viewed', { type: 'rating', id: whoRow.id, label: `${c?.name ?? whoRow.council}, ${whoRow.state} (${whoRow.month})` })
    }
  }

  return (
    <>
      <h1>Rating comments</h1>
      <p className="lead">
        Comments people add to their local government rating. Approve those that are about the council&apos;s work; turn down anything with personal
        details, insults, threats or adverts. The score counts either way. Ratings are currently <strong>{settings.ratingsMode}</strong>.
      </p>
      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
          {notice.text}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="empty-state" data-testid="comments-empty">
          <h3>No comments waiting</h3>
          <p>New comments appear here when people rate their local government.</p>
        </div>
      ) : (
        <div data-testid="pending-comments">
          {rows.map((r) => {
            const c = findCouncil(r.state, r.council)
            const scores = r as unknown as Record<string, number | null>
            return (
              <article key={r.id} className="comment-card" data-testid="pending-comment">
                <strong>{c ? <Link href={councilPath(c)}>{c.name}</Link> : r.council}</strong>, {r.state} · {monthLabel(r.month)}
                <div className="sub">
                  {formatLagos(r.updatedAt)} · {AREAS.filter((a) => scores[a.key] != null).map((a) => `${a.label}: ${formatScore(scores[a.key])}`).join(' · ')}
                </div>
                <blockquote>{r.comment}</blockquote>
                {rater?.id === r.id ? (
                  <p className="sub" data-testid="rater">
                    Written by {rater.name} · {rater.phone} · {rater.email} (this view is in the activity log)
                  </p>
                ) : (
                  <p className="sub">
                    <Link href={`/admin/ratings?who=${r.id}`}>Show who wrote this</Link> (recorded in the activity log)
                  </p>
                )}
                <div className="actions">
                  <form action={moderateComment}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="seen" value={r.comment ?? ''} />
                    <button className="btn btn-primary btn-sm" name="decision" value="approve" type="submit">
                      Approve
                    </button>
                  </form>
                  <form action={moderateComment}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="seen" value={r.comment ?? ''} />
                    <button className="btn btn-ghost btn-sm" name="decision" value="reject" type="submit">
                      Do not show
                    </button>
                  </form>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
