import 'server-only'
import { and, isNull, lt } from 'drizzle-orm'
import { db, schema } from '@/db'
import { removeFile } from './storage'

/** Photos uploaded but never sent with a report or project update are removed after a day, with their files. */
export async function removeAbandonedUploads(now = new Date()) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60_000)
  const old = await db
    .select({ id: schema.reportMedia.id, key: schema.reportMedia.storageKey })
    .from(schema.reportMedia)
    .where(and(isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId), lt(schema.reportMedia.createdAt, cutoff)))
    .limit(500)
  for (const m of old) {
    if (m.key) await removeFile(m.key).catch(() => undefined)
  }
  if (old.length) {
    await db.delete(schema.reportMedia).where(and(isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId), lt(schema.reportMedia.createdAt, cutoff)))
    console.log(`[cleanup] removed ${old.length} photo(s) never sent with a report`)
  }
  // Expired sign-in codes and sessions.
  await db.delete(schema.citizenCodes).where(lt(schema.citizenCodes.expiresAt, now))
  await db.delete(schema.citizenSessions).where(lt(schema.citizenSessions.expiresAt, now))
  await db.delete(schema.staffSessions).where(lt(schema.staffSessions.expiresAt, now))
}
