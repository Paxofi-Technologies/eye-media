/**
 * Retention rule D22: a video still rejected 90 days after its rejection is deleted, with its Mux asset and
 * moderation reviews. The audit log keeps who rejected it, when, and why. Within the 90 days a reporter can still
 * revise it and send it for review again.
 *
 * The logic takes its I/O as arguments so it can be tested without a database or Mux.
 */

export const REJECTED_RETENTION_DAYS = 90
export const RETENTION_ACTOR = 'Eye TV (automatic clean-up)'
const DAY_MS = 86_400_000

export type ExpiredVideo = { id: string; title: string; muxAssetId: string | null }

export type RetentionDeps = {
  /** Rejected videos whose last rejection and last change are both before `cutoff`, oldest first. */
  findExpired: (cutoff: Date, limit: number) => Promise<ExpiredVideo[]>
  /** Deletes the Mux asset; resolves when it is gone or never existed. */
  deleteAsset: (assetId: string) => Promise<void>
  deleteVideo: (id: string) => Promise<void>
  audit: (video: ExpiredVideo) => Promise<void>
}

export const retentionCutoff = (now: Date) => new Date(now.getTime() - REJECTED_RETENTION_DAYS * DAY_MS)

/**
 * Deletes up to `limit` expired rejected videos. A video whose Mux asset cannot be deleted right now (Mux down,
 * not configured) is left in place and tried again next time, so media is never orphaned at Mux.
 */
export async function purgeRejected(deps: RetentionDeps, now = new Date(), limit = 50) {
  const expired = await deps.findExpired(retentionCutoff(now), limit)
  const deleted: string[] = []
  const failed: { id: string; error: string }[] = []
  for (const v of expired) {
    try {
      if (v.muxAssetId) await deps.deleteAsset(v.muxAssetId)
      await deps.deleteVideo(v.id)
      await deps.audit(v)
      deleted.push(v.id)
    } catch (e) {
      failed.push({ id: v.id, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return { deleted, failed }
}
