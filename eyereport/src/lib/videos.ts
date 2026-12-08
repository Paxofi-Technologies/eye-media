import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, count, eq, inArray, isNull, or, type SQL } from 'drizzle-orm'
import { db, schema } from '@/db'
import { MuxError, cancelDirectUpload, createDirectUpload, deleteAsset, getAsset, getDirectUpload, signPlaybackToken, videosEnabled, type MuxAsset } from './mux'
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from './report-validation'
import { siteUrl } from './site'

/**
 * Citizen videos (D42). The phone sends the file straight to Mux in chunks (resumable on weak connections); this
 * server never holds it. Every video is private on Mux (signed playback); this app hands out short-lived playback
 * tokens under the same rules as photos.
 */
const m = schema.reportMedia
const MAX_PENDING_VIDEOS = 3
const TOKEN_TTL_S = 6 * 60 * 60

export class VideoError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const asVideoError = (e: unknown): never => {
  if (e instanceof VideoError) throw e
  if (e instanceof MuxError) {
    console.error('[video]', e.message)
    throw new VideoError('The video service is not responding. Please try again in a moment.', 502)
  }
  throw e
}

/** Starts a direct upload to Mux for this citizen. The browser uploads to the returned URL. */
export async function startVideoUpload(citizenId: string, size: number): Promise<{ id: string; url: string }> {
  if (!videosEnabled()) throw new VideoError('Video upload is not available yet.', 503)
  if (!Number.isSafeInteger(size) || size <= 0) throw new VideoError('That file is empty.', 400)
  if (size > MAX_VIDEO_BYTES) throw new VideoError('This video is larger than 200 MB. Record a shorter clip (up to 5 minutes).', 413)
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(m)
    .where(and(eq(m.citizenId, citizenId), eq(m.kind, 'video'), isNull(m.reportId), isNull(m.projectUpdateId)))
  if (n >= MAX_PENDING_VIDEOS) throw new VideoError('You have videos waiting that were never sent. Send your report or remove them first.', 409)
  const id = randomUUID()
  try {
    const up = await createDirectUpload({ corsOrigin: new URL(siteUrl()).origin, passthrough: id })
    await db.insert(m).values({ id, citizenId, kind: 'video', mimeType: 'video/*', byteSize: size, muxUploadId: up.id, videoStatus: 'uploading' })
    return { id, url: up.url }
  } catch (e) {
    return asVideoError(e)
  }
}

/** After the browser has sent the whole file: true once Mux has turned it into a video asset (it is then processing). */
export async function completeVideoUpload(id: string, citizenId: string): Promise<boolean> {
  const [row] = await db.select().from(m).where(and(eq(m.id, id), eq(m.citizenId, citizenId), eq(m.kind, 'video'))).limit(1)
  if (!row) throw new VideoError('Video not found.', 404)
  if (row.videoStatus === 'errored') throw new VideoError(row.videoError ?? 'This video could not be used.', 422)
  if (row.videoStatus !== 'uploading') return true
  try {
    const up = await getDirectUpload(row.muxUploadId!)
    if (['errored', 'cancelled', 'timed_out'].includes(up.status)) {
      await db.update(m).set({ videoStatus: 'errored', videoError: 'The upload did not finish.' }).where(eq(m.id, id))
      throw new VideoError('The upload did not finish. Please add the video again.', 422)
    }
    if (up.status !== 'asset_created' || !up.asset_id) return false
    await db.update(m).set({ muxAssetId: up.asset_id, videoStatus: 'processing', checkedAt: new Date() }).where(and(eq(m.id, id), eq(m.videoStatus, 'uploading')))
    return true
  } catch (e) {
    return asVideoError(e)
  }
}

/** Records what Mux says about an asset (from the webhook, or when we ask). Over-long videos are removed. */
export async function applyAsset(asset: Pick<MuxAsset, 'id' | 'status' | 'duration' | 'playback_ids' | 'passthrough'>) {
  const where: SQL = asset.passthrough ? or(eq(m.muxAssetId, asset.id), eq(m.id, asset.passthrough))! : eq(m.muxAssetId, asset.id)
  const [row] = await db.select().from(m).where(and(where, eq(m.kind, 'video'))).limit(1)
  if (!row) return false
  if (asset.status === 'errored') {
    await db.update(m).set({ muxAssetId: asset.id, videoStatus: 'errored', videoError: 'Mux could not process this video.', checkedAt: new Date() }).where(eq(m.id, row.id))
    return true
  }
  if (asset.status !== 'ready') {
    await db.update(m).set({ muxAssetId: asset.id, checkedAt: new Date(), ...(row.videoStatus === 'uploading' ? { videoStatus: 'processing' } : {}) }).where(eq(m.id, row.id))
    return true
  }
  const seconds = asset.duration ? Math.round(asset.duration) : null
  if (seconds && seconds > MAX_VIDEO_SECONDS + 5) {
    await deleteAsset(asset.id).catch(() => undefined)
    await db.update(m).set({ muxAssetId: asset.id, videoStatus: 'errored', videoError: `Longer than ${MAX_VIDEO_SECONDS / 60} minutes, so it was not kept.`, durationSeconds: seconds, checkedAt: new Date() }).where(eq(m.id, row.id))
    return true
  }
  const playbackId = asset.playback_ids?.find((p) => p.policy === 'signed')?.id ?? null
  await db.update(m).set({ muxAssetId: asset.id, muxPlaybackId: playbackId, videoStatus: playbackId ? 'ready' : 'errored', videoError: playbackId ? null : 'No private playback on Mux.', durationSeconds: seconds, checkedAt: new Date() }).where(eq(m.id, row.id))
  return true
}

type VideoRow = typeof m.$inferSelect

/** Without a webhook (or if one was missed), asks Mux about videos still processing, at most every 20 seconds each. */
async function refresh(rows: VideoRow[]) {
  const due = rows.filter((r) => r.videoStatus === 'processing' && r.muxAssetId && (!r.checkedAt || Date.now() - r.checkedAt.getTime() > 20_000))
  await Promise.all(due.slice(0, 5).map((r) => getAsset(r.muxAssetId!).then(applyAsset, () => undefined)))
  return due.length ? db.select().from(m).where(inArray(m.id, rows.map((r) => r.id))) : rows
}

export type Playable =
  | { id: string; state: 'ready'; playbackId: string; token: string; thumbToken: string; durationSeconds: number | null }
  | { id: string; state: 'processing' | 'uploading' | 'errored'; error: string | null }

/** Videos attached to these reports or project updates, ready to play. Callers decide who may see them. */
export async function videosFor(target: { reportIds?: string[]; updateIds?: string[] }): Promise<Map<string, Playable[]>> {
  const parts: SQL[] = []
  if (target.reportIds?.length) parts.push(inArray(m.reportId, target.reportIds))
  if (target.updateIds?.length) parts.push(inArray(m.projectUpdateId, target.updateIds))
  const out = new Map<string, Playable[]>()
  if (!parts.length) return out
  let rows = await db.select().from(m).where(and(eq(m.kind, 'video'), or(...parts)))
  if (!rows.length) return out
  rows = await refresh(rows)
  for (const r of rows) {
    const key = (r.reportId ?? r.projectUpdateId)!
    let p: Playable
    if (r.videoStatus === 'ready' && r.muxPlaybackId && videosEnabled()) {
      p = { id: r.id, state: 'ready', playbackId: r.muxPlaybackId, token: signPlaybackToken(r.muxPlaybackId, 'v', TOKEN_TTL_S), thumbToken: signPlaybackToken(r.muxPlaybackId, 't', TOKEN_TTL_S), durationSeconds: r.durationSeconds }
    } else p = { id: r.id, state: r.videoStatus === 'ready' ? 'processing' : (r.videoStatus ?? 'processing'), error: r.videoError }
    out.set(key, [...(out.get(key) ?? []), p])
  }
  return out
}

/** A video this citizen uploaded, finished uploading and not yet sent with anything: safe to attach. */
export async function videoIsFree(citizenId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: m.id })
    .from(m)
    .where(and(eq(m.id, id), eq(m.citizenId, citizenId), eq(m.kind, 'video'), isNull(m.reportId), isNull(m.projectUpdateId), inArray(m.videoStatus, ['processing', 'ready'])))
    .limit(1)
  return !!row
}

/** Removes a video from Mux (an upload in progress, or the finished asset). False if Mux could not be reached. */
export async function removeFromMux(row: Pick<VideoRow, 'muxAssetId' | 'muxUploadId'>): Promise<boolean> {
  const gone = (e: unknown) => {
    if (e instanceof MuxError && (e.status === 404 || e.status === 400)) return
    throw e
  }
  try {
    let assetId = row.muxAssetId
    if (!assetId && row.muxUploadId) assetId = (await getDirectUpload(row.muxUploadId).catch((e) => (gone(e), null)))?.asset_id ?? null
    if (assetId) await deleteAsset(assetId).catch(gone)
    else if (row.muxUploadId) await cancelDirectUpload(row.muxUploadId).catch(gone)
    return true
  } catch {
    return false
  }
}
