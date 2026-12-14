import 'server-only'
import { and, asc, eq, inArray, lte, ne } from 'drizzle-orm'
import { db, schema } from '@/db'
import type { EyeTvHandoff, HandoffStatus } from '@/db/schema'
import { recordAudit } from './audit'
import { findCouncil } from './councils'
import { buildPayload, classifyResponse, EVENT_STATUS, eyeTvConfig, MAX_SEND_ATTEMPTS, postJson, retryDelayMs, safeEyeTvUrl, signBody, type EyeTvEvent } from './eyetv'
import { PUBLIC_STATUSES } from './moderation'
import { MuxError, getAsset, mp4Of, requestMp4, signedMp4Url, videosEnabled } from './mux'

/**
 * EyeReport → Eye TV hand-off (D47). When a report with a video is published, the video goes to the Eye TV editors'
 * queue: Mux makes an MP4 copy of that one video, Eye TV is sent a short-lived link to it with the report's public
 * text, and Eye TV later tells us what its editor decided. Everything runs in the background (src/instrumentation.ts)
 * and never blocks a moderator.
 */
const h = schema.eyeTvHandoffs
const ACTIVE: readonly HandoffStatus[] = ['waiting_video', 'preparing_mp4', 'sending']
const MP4_WAIT_MS = 6 * 60 * 60_000
const VIDEO_WAIT_MS = 24 * 60 * 60_000
// How soon to look again while Mux works. EYETV_JOB_INTERVAL_MS is for the tests only (it also shortens retries).
const TEST_INTERVAL = Number(process.env.EYETV_JOB_INTERVAL_MS) || 0
const POLL_MS = TEST_INTERVAL || 30_000

export function handoffEnabled(): boolean {
  return eyeTvConfig().secretOk && videosEnabled()
}

export type QueueResult = 'queued' | 'requeued' | 'exists' | 'no_video' | 'disabled' | 'not_public'

/** Puts a published report's video in line for Eye TV. A failed hand-off is started again; any other one is left. */
export async function queueHandoff(reportId: string, actor: { id: string | null; name: string }): Promise<QueueResult> {
  if (!handoffEnabled()) return 'disabled'
  const [report] = await db.select({ status: schema.reports.status }).from(schema.reports).where(eq(schema.reports.id, reportId)).limit(1)
  if (!report || !PUBLIC_STATUSES.includes(report.status)) return 'not_public'
  const [video] = await db
    .select({ id: schema.reportMedia.id })
    .from(schema.reportMedia)
    .where(and(eq(schema.reportMedia.reportId, reportId), eq(schema.reportMedia.kind, 'video'), ne(schema.reportMedia.videoStatus, 'errored')))
    .orderBy(asc(schema.reportMedia.sortOrder), asc(schema.reportMedia.createdAt))
    .limit(1)
  const [existing] = await db.select().from(h).where(eq(h.reportId, reportId)).limit(1)
  if (existing) {
    if (existing.status !== 'failed') return 'exists'
    if (!video) return 'no_video'
    await db
      .update(h)
      .set({ status: 'waiting_video', mediaId: video.id, attempts: 0, lastError: null, nextAttemptAt: new Date(), requestedById: actor.id, requestedByName: actor.name, createdAt: new Date(), updatedAt: new Date() })
      .where(and(eq(h.id, existing.id), eq(h.status, 'failed')))
    kick()
    return 'requeued'
  }
  if (!video) return 'no_video'
  try {
    await db.insert(h).values({ reportId, mediaId: video.id, requestedById: actor.id, requestedByName: actor.name })
  } catch (e) {
    if (/Duplicate entry/i.test(String((e as { message?: string })?.message ?? e)) || (e as { cause?: { code?: string } })?.cause?.code === 'ER_DUP_ENTRY') return 'exists'
    throw e
  }
  kick()
  return 'queued'
}

/** Starts a run now (after a publish or a manual send), without waiting for it. */
function kick() {
  setTimeout(() => void runHandoffs().catch((e) => console.error('[eyetv] run failed', e instanceof Error ? e.message : e)), 0).unref?.()
}

const g = globalThis as { __eyeTvRunning?: boolean }

/** Moves every due hand-off one step on. Called every 30 seconds and after a publish. Never runs twice at once. */
export async function runHandoffs(): Promise<number> {
  if (g.__eyeTvRunning || !handoffEnabled()) return 0
  g.__eyeTvRunning = true
  try {
    const due = await db
      .select()
      .from(h)
      .where(and(inArray(h.status, [...ACTIVE]), lte(h.nextAttemptAt, new Date())))
      .orderBy(asc(h.nextAttemptAt))
      .limit(10)
    for (const row of due) {
      try {
        await step(row)
      } catch (e) {
        console.error('[eyetv] hand-off step failed', e instanceof Error ? e.message : e)
        await later(row, 'sending', 'Unexpected error; will try again.', true)
      }
    }
    return due.length
  } finally {
    g.__eyeTvRunning = false
  }
}

const set = (row: EyeTvHandoff, values: Partial<typeof h.$inferInsert>) => db.update(h).set({ ...values, updatedAt: new Date() }).where(eq(h.id, row.id))

const fail = (row: EyeTvHandoff, message: string) => set(row, { status: 'failed', lastError: message.slice(0, 500) })

/** Tries again later. `counted` steps count towards giving up (errors); waiting for Mux does not. */
async function later(row: EyeTvHandoff, status: HandoffStatus, message: string | null, counted: boolean, delayMs?: number) {
  const attempts = counted ? row.attempts + 1 : row.attempts
  if (counted && attempts >= MAX_SEND_ATTEMPTS) return fail(row, `${message ?? 'Gave up'} (after ${attempts} tries)`)
  await set(row, { status, attempts, lastError: message?.slice(0, 500) ?? null, nextAttemptAt: new Date(Date.now() + (TEST_INTERVAL || delayMs || (counted ? retryDelayMs(attempts) : POLL_MS))) })
}

async function step(row: EyeTvHandoff) {
  const [report] = await db
    .select({ r: schema.reports, categorySlug: schema.reportCategories.slug })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .where(eq(schema.reports.id, row.reportId))
    .limit(1)
  if (!report || !PUBLIC_STATUSES.includes(report.r.status)) return fail(row, 'The report was unpublished before it was sent, so it was not sent.')
  const [media] = await db.select().from(schema.reportMedia).where(eq(schema.reportMedia.id, row.mediaId)).limit(1)
  if (!media || media.videoStatus === 'errored' || media.reportId !== row.reportId) return fail(row, 'The video could not be used.')
  const age = Date.now() - row.createdAt.getTime()
  if (media.videoStatus !== 'ready' || !media.muxAssetId || !media.muxPlaybackId) {
    if (age > VIDEO_WAIT_MS) return fail(row, 'The video was still not ready after a day.')
    return later(row, 'waiting_video', null, false, 60_000)
  }

  let mp4: ReturnType<typeof mp4Of>
  try {
    mp4 = mp4Of(await getAsset(media.muxAssetId))
    if (!mp4) {
      await requestMp4(media.muxAssetId)
      return later(row, 'preparing_mp4', null, false)
    }
  } catch (e) {
    if (e instanceof MuxError && e.status === 404) return fail(row, 'The video is no longer on Mux.')
    return later(row, row.status, e instanceof Error ? e.message : 'Mux did not answer.', true)
  }
  if (mp4.errored) return fail(row, 'Mux could not make an MP4 copy of this video.')
  if (!mp4.ready) {
    if (age > MP4_WAIT_MS) return fail(row, 'Mux took too long to make the MP4 copy.')
    return later(row, 'preparing_mp4', null, false)
  }

  const payload = buildPayload({
    reference: report.r.reference,
    title: report.r.title,
    description: report.r.description,
    categorySlug: report.categorySlug,
    place: [report.r.area, findCouncil(report.r.state, report.r.council)?.name, report.r.state].filter(Boolean).join(', '),
    videoUrl: signedMp4Url(media.muxPlaybackId, mp4.name),
  })
  const cfg = eyeTvConfig()
  const body = JSON.stringify(payload)
  let res: { status: number; body: string }
  try {
    res = await postJson(cfg.endpoint, body, { 'x-eyereport-signature': signBody(body, cfg.secret) })
  } catch (e) {
    return later(row, 'sending', `Could not reach Eye TV (${e instanceof Error ? e.message : 'network error'}).`, true)
  }
  let json: { id?: unknown; error?: unknown } = {}
  try {
    json = JSON.parse(res.body)
  } catch {
    /* not JSON */
  }
  const said = typeof json.error === 'string' ? json.error.slice(0, 300) : `HTTP ${res.status}`
  switch (classifyResponse(res.status)) {
    case 'sent':
      return set(row, { status: 'sent', attempts: row.attempts + 1, lastError: null, eyeTvVideoId: typeof json.id === 'string' ? json.id.slice(0, 64) : null })
    case 'retry':
      return later(row, 'sending', `Eye TV is busy (${said}).`, true)
    case 'signature':
      return fail(row, 'Eye TV did not accept the signature. Check that EYE_REPORT_WEBHOOK_SECRET is the same on both sites and that the server clock is right, then send again.')
    default:
      return fail(row, res.status === 422 ? `Eye TV could not use the video link: ${said}` : `Eye TV refused it: ${said}`)
  }
}

/**
 * Applies Eye TV's decision. Events can arrive late, twice or out of order (Eye TV retries for hours), so one older
 * than the last decision we hold is ignored. Returns false only if the report is unknown to us.
 */
export async function applyEyeTvEvent(e: EyeTvEvent): Promise<boolean> {
  const [row] = await db
    .select({ handoff: h, reference: schema.reports.reference, title: schema.reports.title })
    .from(h)
    .innerJoin(schema.reports, eq(schema.reports.id, h.reportId))
    .where(eq(schema.reports.reference, e.externalId))
    .limit(1)
  if (!row) return false
  const status = EVENT_STATUS[e.event]
  if (!status) return true // e.g. video.approved: nothing to show yet
  const at = new Date(e.occurredAt)
  if (row.handoff.decidedAt && at < row.handoff.decidedAt) return true
  if (row.handoff.decidedAt && at.getTime() === row.handoff.decidedAt.getTime() && row.handoff.status === status) return true
  const url = status === 'published' ? safeEyeTvUrl(e.eyeTvUrl, eyeTvConfig().base) : null
  await db
    .update(h)
    .set({
      status,
      decidedAt: at,
      eyeTvUrl: url,
      ...(e.videoId ? { eyeTvVideoId: e.videoId.slice(0, 64) } : {}),
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(h.id, row.handoff.id))
  await recordAudit({ id: null, name: 'Eye TV' }, 'report.eyetv_decision', { type: 'report', id: row.handoff.reportId, label: `${row.reference} ${row.title}` }, STATUS_TEXT[status])
  return true
}

export const STATUS_TEXT: Record<HandoffStatus, string> = {
  waiting_video: 'Waiting for the video to finish processing',
  preparing_mp4: 'Mux is making an MP4 copy for Eye TV',
  sending: 'Sending to Eye TV',
  sent: 'With the Eye TV editors',
  published: 'Live on Eye TV',
  rejected: 'Not used by Eye TV',
  unpublished: 'Taken down from Eye TV',
  failed: 'Not sent',
}

export async function handoffFor(reportId: string): Promise<EyeTvHandoff | null> {
  const [row] = await db.select().from(h).where(eq(h.reportId, reportId)).limit(1)
  return row ?? null
}

/** The Eye TV link to show the public and the reporter, once Eye TV has published the video. */
export async function eyeTvLinkFor(reportId: string): Promise<string | null> {
  const [row] = await db.select({ status: h.status, url: h.eyeTvUrl }).from(h).where(eq(h.reportId, reportId)).limit(1)
  return row?.status === 'published' && row.url ? row.url : null
}
