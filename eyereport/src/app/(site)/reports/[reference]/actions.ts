'use server'

import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { requireCitizen } from '@/lib/citizen-auth'
import { RateLimiter } from '@/lib/rate-limit'

const repliesPerHour = new RateLimiter(10, 60 * 60_000)

/** The reporter answers an editor's request for more details; the report goes back to review. */
export async function replyToEditor(formData: FormData) {
  const reference = String(formData.get('reference') ?? '').slice(0, 12)
  if (!/^ER-[0-9A-Z]{6}$/.test(reference)) redirect('/dashboard')
  const me = await requireCitizen(`/reports/${reference}`)
  const body = String(formData.get('reply') ?? '').trim().slice(0, 2000)
  const back = (msg: string) => redirect(`/reports/${reference}?reply=${msg}#reply`)
  if (body.length < 2) back('empty')
  if (!repliesPerHour.hit(me.id)) back('too_many')

  const [report] = await db
    .select({ id: schema.reports.id, title: schema.reports.title, status: schema.reports.status })
    .from(schema.reports)
    .where(and(eq(schema.reports.reference, reference), eq(schema.reports.citizenId, me.id)))
    .limit(1)
  if (!report) redirect('/dashboard')
  if (report.status !== 'needs_info') back('closed')

  await db.transaction(async (tx) => {
    await tx.insert(schema.reportMessages).values({ reportId: report.id, author: 'citizen', body })
    await tx
      .update(schema.reports)
      .set({ status: 'under_review', updatedAt: new Date() })
      .where(and(eq(schema.reports.id, report.id), eq(schema.reports.status, 'needs_info')))
    await recordAudit({ id: null, name: 'Reporter' }, 'report.reporter_replied', { type: 'report', id: report.id, label: `${reference} ${report.title}` }, null, tx)
  })
  back('sent')
}
