import 'server-only'
import { and, asc, eq, lt, notExists, sql } from 'drizzle-orm'
import { db, schema } from '@/db'
import { recordAudit } from './audit'
import { invalidatePublicData } from './data-cache'
import { MuxError, deleteAsset, muxStatus } from './mux'
import { purgeRejected, REJECTED_RETENTION_DAYS, RETENTION_ACTOR, type ExpiredVideo } from './retention'

const { videos, moderationReviews: reviews } = schema

async function findExpired(cutoff: Date, limit: number): Promise<ExpiredVideo[]> {
  return db
    .select({ id: videos.id, title: videos.title, muxAssetId: videos.muxAssetId })
    .from(videos)
    .where(
      and(
        eq(videos.status, 'rejected'),
        lt(videos.updatedAt, cutoff),
        // Not rejected again (or re-reviewed) inside the window.
        notExists(
          db
            .select({ one: sql`1` })
            .from(reviews)
            .where(and(eq(reviews.videoId, videos.id), sql`${reviews.createdAt} >= ${cutoff}`)),
        ),
      ),
    )
    .orderBy(asc(videos.updatedAt))
    .limit(limit)
}

async function removeAsset(assetId: string) {
  if (!muxStatus().api) throw new Error('Mux is not configured, so the media cannot be deleted yet.')
  try {
    await deleteAsset(assetId)
  } catch (e) {
    if (e instanceof MuxError && e.status === 404) return // already gone
    throw e
  }
}

/** Runs the D22 clean-up once. Safe to run often and from several processes: it only touches expired rows. */
export async function runRejectedRetention(now = new Date()) {
  const result = await purgeRejected(
    {
      findExpired,
      deleteAsset: removeAsset,
      // Reviews, channel slots and outbox rows go with it (ON DELETE CASCADE); the audit log is kept.
      deleteVideo: async (id) => void (await db.delete(videos).where(and(eq(videos.id, id), eq(videos.status, 'rejected')))),
      audit: (v) =>
        recordAudit({ id: null, name: RETENTION_ACTOR }, 'video.deleted', { type: 'video', id: v.id, label: v.title }, `Rejected more than ${REJECTED_RETENTION_DAYS} days ago: deleted with its media (retention rule D22).`),
    },
    now,
  )
  if (result.deleted.length) {
    invalidatePublicData()
    console.log(`[retention] deleted ${result.deleted.length} rejected video(s) older than ${REJECTED_RETENTION_DAYS} days`)
  }
  for (const f of result.failed) console.error(`[retention] kept video ${f.id} for now: ${f.error}`)
  return result
}
