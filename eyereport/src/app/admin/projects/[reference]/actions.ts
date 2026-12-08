'use server'

import { redirect } from 'next/navigation'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit, type AuditAction } from '@/lib/audit'
import { recomputeProgress } from '@/lib/project-data'
import { PROJECT_REF } from '@/lib/projects'
import type { Permission } from '@/lib/rbac'
import { authorize, NotAllowed, type SessionStaff } from '@/lib/staff-auth'

const p = schema.projects
const u = schema.projectUpdates
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? '').trim().slice(0, max)
const back = (reference: string, msg: string): never => redirect(`/admin/projects/${reference}?msg=${msg}`)

async function start(formData: FormData, permission: Permission) {
  const reference = text(formData.get('reference'), 12)
  if (!PROJECT_REF.test(reference)) redirect('/admin/projects')
  let me: SessionStaff
  try {
    me = await authorize(permission)
  } catch (e) {
    if (e instanceof NotAllowed) back(reference, 'forbidden')
    throw e
  }
  const [project] = await db.select().from(p).where(eq(p.reference, reference)).limit(1)
  if (!project) redirect('/admin/projects')
  return { reference, me: me!, project: project! }
}

const audit = (me: SessionStaff, action: AuditAction, project: { id: string; reference: string; title: string }, notes?: string | null) =>
  recordAudit(me, action, { type: 'project', id: project.id, label: `${project.reference} ${project.title}` }, notes)

/** Publishes a new project together with the evidence it was sent with (D40). Editors and administrators. */
export async function publishProject(formData: FormData) {
  const { reference, me, project } = await start(formData, 'report.publish')
  const ok = await db.transaction(async (tx) => {
    const [res] = await tx
      .update(p)
      .set({ review: 'published', publishedAt: new Date(), reviewerId: me.id, reviewedAt: new Date(), reviewNote: null, updatedAt: new Date() })
      .where(and(eq(p.id, project.id), eq(p.review, 'pending')))
    if (!res.affectedRows) return false
    const [first] = await tx.select({ id: u.id }).from(u).where(and(eq(u.projectId, project.id), eq(u.review, 'pending'))).orderBy(asc(u.createdAt)).limit(1)
    if (first) await tx.update(u).set({ review: 'approved', reviewerId: me.id, reviewedAt: new Date() }).where(eq(u.id, first.id))
    await recomputeProgress(tx, project.id)
    return true
  })
  if (!ok) back(reference, 'changed')
  await audit(me, 'project.published', project)
  back(reference, 'published')
}

/** Turns down a new project, or takes a published one down, with a reason the citizen sees. */
export async function rejectProject(formData: FormData) {
  const unpublish = formData.get('unpublish') === '1'
  const { reference, me, project } = await start(formData, unpublish ? 'report.publish' : 'queue.moderate')
  const reason = text(formData.get('reason'), 500)
  if (!reason) back(reference, 'missing_reason')
  const [res] = await db
    .update(p)
    .set({ review: 'rejected', reviewNote: reason, reviewerId: me.id, reviewedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(p.id, project.id), eq(p.review, unpublish ? 'published' : 'pending')))
  if (!res.affectedRows) back(reference, 'changed')
  await audit(me, unpublish ? 'project.unpublished' : 'project.rejected', project, reason)
  back(reference, unpublish ? 'unpublished' : 'rejected')
}

/** Approves or turns down one piece of evidence on a published project; the status follows the latest approved one. */
export async function reviewUpdate(formData: FormData) {
  const approve = formData.get('decision') === 'approve'
  const { reference, me, project } = await start(formData, approve ? 'report.publish' : 'queue.moderate')
  const updateId = text(formData.get('update'), 40)
  const reason = text(formData.get('reason'), 500) || null
  if (approve && project.review !== 'published') back(reference, 'not_published')
  const [res] = await db
    .update(u)
    .set({ review: approve ? 'approved' : 'rejected', reviewNote: approve ? null : reason, reviewerId: me.id, reviewedAt: new Date() })
    .where(and(eq(u.id, updateId), eq(u.projectId, project.id), eq(u.review, 'pending')))
  if (!res.affectedRows) back(reference, 'changed')
  await recomputeProgress(db, project.id)
  await audit(me, approve ? 'project.update_approved' : 'project.update_rejected', project, reason)
  back(reference, approve ? 'update_approved' : 'update_rejected')
}

/**
 * Merges a duplicate into another published project in the same place: all its evidence moves across, with its
 * checks, and its address leads to the other project from now on.
 */
export async function mergeProject(formData: FormData) {
  const { reference, me, project } = await start(formData, 'report.publish')
  const targetRef = text(formData.get('target'), 12).toUpperCase()
  if (!PROJECT_REF.test(targetRef) || targetRef === reference) back(reference, 'bad_target')
  const [target] = await db.select().from(p).where(and(eq(p.reference, targetRef), eq(p.review, 'published'))).limit(1)
  if (!target) back(reference, 'bad_target')
  const ok = await db.transaction(async (tx) => {
    const [res] = await tx
      .update(p)
      .set({ review: 'merged', mergedIntoId: target!.id, reviewerId: me.id, reviewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(p.id, project.id), inArray(p.review, ['pending', 'published'])))
    if (!res.affectedRows) return false
    await tx.update(u).set({ projectId: target!.id }).where(eq(u.projectId, project.id))
    // Anything merged into this one earlier now points at the new home too.
    await tx.update(p).set({ mergedIntoId: target!.id }).where(eq(p.mergedIntoId, project.id))
    await recomputeProgress(tx, target!.id)
    await recomputeProgress(tx, project.id)
    return true
  })
  if (!ok) back(reference, 'changed')
  await audit(me, 'project.merged', project, `Merged into ${target!.reference} ${target!.title}`)
  redirect(`/admin/projects/${target!.reference}?msg=merged`)
}
