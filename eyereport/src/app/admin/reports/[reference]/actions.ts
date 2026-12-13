'use server'

import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { statusMail } from '@/lib/citizen-mail'
import { sendMail } from '@/lib/mail'
import { explainMailError } from '@/lib/mail-transport'
import { findCouncil } from '@/lib/councils'
import { queueHandoff } from '@/lib/eyetv-handoff'
import { checkModeration, isModerationAction, RULES } from '@/lib/moderation'
import { can } from '@/lib/rbac'
import { authorize, NotAllowed } from '@/lib/staff-auth'

const REF = /^ER-[0-9A-Z]{6}$/
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? '').trim().slice(0, max)
const back = (reference: string, msg: string) => redirect(`/admin/reports/${reference}?msg=${msg}`)

/**
 * Applies one moderation action. The status update only goes through if the report is still in the status the
 * moderator saw (`seen`), so two people acting at once cannot overwrite each other.
 */
export async function moderate(formData: FormData) {
  const reference = text(formData.get('reference'), 12)
  if (!REF.test(reference)) redirect('/admin')
  let me
  try {
    me = await authorize('queue.moderate')
  } catch (e) {
    if (e instanceof NotAllowed) back(reference, 'forbidden')
    throw e
  }
  const action = formData.get('action')
  if (!isModerationAction(action)) back(reference, 'unknown')
  if (!isModerationAction(action)) return
  const seen = text(formData.get('seen'), 20)
  const message = text(formData.get('message'), 500)
  const agency = text(formData.get('agency'), 120)
  const duplicateRef = text(formData.get('duplicateOf'), 12).toUpperCase()

  const [report] = await db
    .select({ r: schema.reports, email: schema.citizens.email, name: schema.citizens.name })
    .from(schema.reports)
    .innerJoin(schema.citizens, eq(schema.citizens.id, schema.reports.citizenId))
    .where(eq(schema.reports.reference, reference))
    .limit(1)
  if (!report) redirect('/admin')
  if (seen !== report.r.status) back(reference, 'changed')

  const check = checkModeration(action, report.r.status, (p) => can(me.role, p), { message, agency, duplicateOf: duplicateRef })
  if (!check.ok) back(reference, check.error)
  if (!check.ok) return

  let duplicateOfId: string | null = null
  if (action === 'duplicate') {
    if (!REF.test(duplicateRef) || duplicateRef === reference) back(reference, 'bad_duplicate')
    const [orig] = await db.select({ id: schema.reports.id }).from(schema.reports).where(eq(schema.reports.reference, duplicateRef)).limit(1)
    if (!orig) return back(reference, 'bad_duplicate')
    duplicateOfId = orig.id
  }

  const rule = RULES[action]
  const toReporter = rule.needs === 'message' || (action === 'resolve' && message) ? message : null
  const changed = await db.transaction(async (tx) => {
    const res = await tx
      .update(schema.reports)
      .set({
        status: check.to,
        reviewerId: me.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
        ...(toReporter !== null ? { statusMessage: toReporter } : {}),
        ...(action === 'duplicate' ? { duplicateOfId } : {}),
        ...(action === 'reopen' ? { duplicateOfId: null } : {}),
        ...(action === 'forward' ? { agency } : {}),
      })
      .where(and(eq(schema.reports.id, report.r.id), eq(schema.reports.status, report.r.status)))
    if (res[0].affectedRows !== 1) return false
    if (toReporter) {
      await tx.insert(schema.reportMessages).values({ reportId: report.r.id, author: 'staff', staffId: me.id, staffName: me.name, body: toReporter })
    }
    const notes = [toReporter, action === 'forward' ? `Agency: ${agency}` : null, action === 'duplicate' ? `Original: ${duplicateRef}` : null]
      .filter(Boolean)
      .join(' · ')
    await recordAudit(me, `report.${action}`, { type: 'report', id: report.r.id, label: `${reference} ${report.r.title}` }, notes || null, tx)
    return true
  })
  if (!changed) back(reference, 'changed')

  // A published report with a video goes to the Eye TV editors (D47). Never blocks the moderator.
  if (action === 'publish') {
    try {
      await queueHandoff(report.r.id, me)
    } catch (e) {
      console.error('[eyetv] could not queue hand-off', e instanceof Error ? e.message : e)
    }
  }

  if (rule.notify) {
    try {
      await sendMail(statusMail(report.email, report.name, reference, report.r.title, check.to, toReporter))
    } catch (e) {
      console.error('[eyereport] email not sent: ' + explainMailError(e))
      back(reference, 'done_no_mail')
    }
  }
  back(reference, 'done')
}

/** An internal note: only staff see it. */
export async function addNote(formData: FormData) {
  const reference = text(formData.get('reference'), 12)
  if (!REF.test(reference)) redirect('/admin')
  let me
  try {
    me = await authorize('queue.moderate')
  } catch (e) {
    if (e instanceof NotAllowed) back(reference, 'forbidden')
    throw e
  }
  const body = text(formData.get('note'), 2000)
  if (!body) back(reference, 'missing_note')
  const [report] = await db.select({ id: schema.reports.id, title: schema.reports.title }).from(schema.reports).where(eq(schema.reports.reference, reference)).limit(1)
  if (!report) redirect('/admin')
  await db.insert(schema.reportMessages).values({ reportId: report.id, author: 'staff', staffId: me.id, staffName: me.name, internal: true, body })
  await recordAudit(me, 'report.note', { type: 'report', id: report.id, label: `${reference} ${report.title}` })
  back(reference, 'noted')
}

/** Sets or corrects a report's local government (older reports had it only as free text). */
export async function setCouncil(formData: FormData) {
  const reference = text(formData.get('reference'), 12)
  if (!REF.test(reference)) redirect('/admin')
  let me
  try {
    me = await authorize('queue.moderate')
  } catch (e) {
    if (e instanceof NotAllowed) back(reference, 'forbidden')
    throw e
  }
  const [report] = await db
    .select({ id: schema.reports.id, title: schema.reports.title, state: schema.reports.state, council: schema.reports.council })
    .from(schema.reports)
    .where(eq(schema.reports.reference, reference))
    .limit(1)
  if (!report) redirect('/admin')
  const council = findCouncil(report.state, text(formData.get('council'), 80))
  if (!council) back(reference, 'missing_council')
  if (council!.slug === report.council) back(reference, 'council_set')
  await db.update(schema.reports).set({ council: council!.slug, updatedAt: new Date() }).where(eq(schema.reports.id, report.id))
  await recordAudit(me, 'report.council_set', { type: 'report', id: report.id, label: `${reference} ${report.title}` }, `${council!.name}, ${report.state}`)
  back(reference, 'council_set')
}

/** Sends a published report's video to Eye TV: for reports published before the hand-off existed, or to try again. */
export async function sendToEyeTv(formData: FormData) {
  const reference = text(formData.get('reference'), 12)
  if (!REF.test(reference)) redirect('/admin')
  let me
  try {
    me = await authorize('report.publish')
  } catch (e) {
    if (e instanceof NotAllowed) back(reference, 'forbidden')
    throw e
  }
  const [report] = await db.select({ id: schema.reports.id, title: schema.reports.title }).from(schema.reports).where(eq(schema.reports.reference, reference)).limit(1)
  if (!report) redirect('/admin')
  const result = await queueHandoff(report.id, me)
  if (result === 'queued' || result === 'requeued') {
    await recordAudit(me, 'report.eyetv_sent', { type: 'report', id: report.id, label: `${reference} ${report.title}` }, result === 'requeued' ? 'Sent again' : null)
  }
  back(reference, `eyetv_${result}`)
}
