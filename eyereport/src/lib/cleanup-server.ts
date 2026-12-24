import 'server-only'
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from './audit'
import { REJECTED_RETENTION_DAYS, rejectedCutoff } from './retention'
import { removeFile } from './storage'
import { removeFromMux } from './videos'

/** Photos and videos uploaded but never sent with a report or project update are removed after a day, with their files. */
export async function removeAbandonedUploads(now = new Date()) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60_000)
  const old = await db
    .select({ id: schema.reportMedia.id, key: schema.reportMedia.storageKey, muxAssetId: schema.reportMedia.muxAssetId, muxUploadId: schema.reportMedia.muxUploadId })
    .from(schema.reportMedia)
    .where(and(isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId), lt(schema.reportMedia.createdAt, cutoff)))
    .limit(500)
  const removed: string[] = []
  for (const m of old) {
    // A photo whose file could not be removed (e.g. R2 did not answer) keeps its row, to try again next time.
    if (m.key && !(await removeFile(m.key).then(() => true, () => false))) continue
    // Videos are on Mux: delete them there first, or keep the row to try again next time (D42).
    if ((m.muxAssetId || m.muxUploadId) && !(await removeFromMux(m))) continue
    removed.push(m.id)
  }
  if (removed.length) {
    await db.delete(schema.reportMedia).where(and(inArray(schema.reportMedia.id, removed), isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId)))
    console.log(`[cleanup] removed ${removed.length} photo(s)/video(s) never sent`)
  }
  // Expired sign-in codes and sessions.
  await db.delete(schema.citizenCodes).where(lt(schema.citizenCodes.expiresAt, now))
  await db.delete(schema.citizenSessions).where(lt(schema.citizenSessions.expiresAt, now))
  await db.delete(schema.staffSessions).where(lt(schema.staffSessions.expiresAt, now))
}

type MediaFiles = { key: string | null; muxAssetId: string | null; muxUploadId: string | null }

/** Removes a photo's file or a video from Mux. False if it could not be removed now (try again next run). */
async function removeMediaFiles(m: MediaFiles): Promise<boolean> {
  if (m.key && !(await removeFile(m.key).then(() => true, () => false))) return false
  if ((m.muxAssetId || m.muxUploadId) && !(await removeFromMux(m))) return false
  return true
}

/**
 * Retention (D48): reports rejected more than a year ago are deleted with their photos, videos, messages and Eye TV
 * record. The files go first; if any cannot be removed now, the report waits for the next run, so no file is left
 * behind without a record. A report reopened in the meantime is not touched.
 */
export async function removeExpiredRejectedReports(now = new Date()): Promise<number> {
  const r = schema.reports
  const decided = sql`COALESCE(${r.reviewedAt}, ${r.updatedAt})`
  const due = and(eq(r.status, 'rejected'), lt(decided, rejectedCutoff(now)))
  const rows = await db.select({ id: r.id, reference: r.reference }).from(r).where(due).limit(100)
  let deleted = 0
  for (const report of rows) {
    const media = await db
      .select({ key: schema.reportMedia.storageKey, muxAssetId: schema.reportMedia.muxAssetId, muxUploadId: schema.reportMedia.muxUploadId })
      .from(schema.reportMedia)
      .where(eq(schema.reportMedia.reportId, report.id))
    let filesGone = true
    for (const m of media) if (!(await removeMediaFiles(m))) filesGone = false
    if (!filesGone) continue
    const gone = await db.transaction(async (tx) => {
      await tx.update(r).set({ duplicateOfId: null }).where(eq(r.duplicateOfId, report.id))
      const res = await tx.delete(r).where(and(eq(r.id, report.id), due))
      if (res[0].affectedRows !== 1) return false
      // Only the reference stays in the activity log, not the title.
      await recordAudit({ id: null, name: 'EyeReport' }, 'report.deleted_retention', { type: 'report', id: report.id, label: report.reference }, `Rejected more than ${REJECTED_RETENTION_DAYS} days ago`, tx)
      return true
    })
    if (gone) deleted++
  }
  if (deleted) console.log(`[cleanup] deleted ${deleted} report(s) rejected more than a year ago`)
  return deleted
}
