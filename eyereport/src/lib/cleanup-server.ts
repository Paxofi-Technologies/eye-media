import 'server-only'
import { and, inArray, isNull, lt } from 'drizzle-orm'
import { db, schema } from '@/db'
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
