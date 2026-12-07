'use server'

import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { findCouncil } from '@/lib/councils'
import { authorize, NotAllowed } from '@/lib/staff-auth'

const back = (msg: string) => redirect(`/admin/ratings?msg=${msg}`)
const t = schema.councilRatings

/**
 * Approves or turns down a rating comment (D39). It only goes through if the comment is still the text the moderator
 * read: if the citizen edited it meanwhile, the new text waits in the queue.
 */
export async function moderateComment(formData: FormData) {
  let me
  try {
    me = await authorize('queue.moderate')
  } catch (e) {
    if (e instanceof NotAllowed) back('forbidden')
    throw e
  }
  const id = String(formData.get('id') ?? '').slice(0, 40)
  const seen = String(formData.get('seen') ?? '')
  const decision = formData.get('decision')
  if (decision !== 'approve' && decision !== 'reject') back('unknown')
  const [row] = await db.select({ state: t.state, council: t.council, month: t.month }).from(t).where(eq(t.id, id)).limit(1)
  if (!row) back('gone')
  const [res] = await db
    .update(t)
    .set({ commentStatus: decision === 'approve' ? 'approved' : 'rejected', commentReviewerId: me!.id })
    .where(and(eq(t.id, id), eq(t.commentStatus, 'pending'), eq(t.comment, seen)))
  if (!res.affectedRows) back('changed')
  const c = findCouncil(row!.state, row!.council)
  await recordAudit(
    me!,
    decision === 'approve' ? 'rating.comment_approved' : 'rating.comment_rejected',
    { type: 'rating', id, label: `${c?.name ?? row!.council}, ${row!.state} (${row!.month})` },
    seen,
  )
  back(decision === 'approve' ? 'approved' : 'rejected')
}
