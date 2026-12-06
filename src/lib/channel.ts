import 'server-only'
import { and, asc, eq, gt, inArray, isNull, like, lt, or, sql } from 'drizzle-orm'
import { db, schema } from '@/db'
import type { Channel } from '@/db/schema'
import { guideEntries } from './channel-payload'
import { cached } from './data-cache'
import {
  resolveChannel,
  videoPlayability,
  type ChannelNow,
  type ChannelSettings,
  type EventLite,
  type SlotLite,
  type VideoLite,
} from './channel-core'

const CHANNEL_SLUG = 'eye-tv'
const HOUR = 3_600_000

export async function getChannel(): Promise<Channel> {
  const row = await db.query.channels.findFirst({ where: eq(schema.channels.slug, CHANNEL_SLUG) })
  if (row) return row
  // The migration creates it; this only covers a database that was emptied by hand.
  const created = { id: crypto.randomUUID(), slug: CHANNEL_SLUG, name: 'Eye TV' }
  await db.insert(schema.channels).values(created)
  return (await db.query.channels.findFirst({ where: eq(schema.channels.slug, CHANNEL_SLUG) }))!
}

export const settingsOf = (c: Channel): ChannelSettings => ({
  onAirStart: c.onAirStart,
  onAirEnd: c.onAirEnd,
  startingSoonMinutes: c.startingSoonMinutes,
  offAirMessage: c.offAirMessage,
})

const toSlot = (r: typeof schema.channelSlots.$inferSelect): SlotLite => ({
  id: r.id,
  kind: r.kind,
  videoId: r.videoId,
  liveEventId: r.liveEventId,
  startsAt: r.startsAt,
  endsAt: r.endsAt,
  pinned: r.pinned,
})

/** Slots that overlap [from, to). */
export async function loadSlots(channelId: string, from: Date, to: Date): Promise<SlotLite[]> {
  const rows = await db
    .select()
    .from(schema.channelSlots)
    .where(and(eq(schema.channelSlots.channelId, channelId), lt(schema.channelSlots.startsAt, to), gt(schema.channelSlots.endsAt, from)))
    .orderBy(asc(schema.channelSlots.startsAt))
  return rows.map(toSlot)
}

export async function loadFallbackIds(channelId: string): Promise<string[]> {
  const rows = await db
    .select({ videoId: schema.channelFallbackItems.videoId })
    .from(schema.channelFallbackItems)
    .where(eq(schema.channelFallbackItems.channelId, channelId))
    .orderBy(asc(schema.channelFallbackItems.position))
  return rows.map((r) => r.videoId)
}

const videoCols = {
  id: schema.videos.id,
  title: schema.videos.title,
  status: schema.videos.status,
  mediaStatus: schema.videos.mediaStatus,
  provider: schema.videos.provider,
  muxPrivatePlaybackId: schema.videos.muxPrivatePlaybackId,
  durationSeconds: schema.videos.durationSeconds,
  rightsBasis: schema.videos.rightsBasis,
  rightsValidUntil: schema.videos.rightsValidUntil,
}

export async function loadVideosLite(ids: string[]): Promise<Map<string, VideoLite>> {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map()
  const rows = await db.select(videoCols).from(schema.videos).where(inArray(schema.videos.id, unique))
  return new Map(rows.map((r) => [r.id, r]))
}

export async function loadEventsLite(ids: string[]): Promise<Map<string, EventLite>> {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map()
  const rows = await db
    .select({ id: schema.liveEvents.id, title: schema.liveEvents.title, status: schema.liveEvents.status })
    .from(schema.liveEvents)
    .where(inArray(schema.liveEvents.id, unique))
  return new Map(rows.map((r) => [r.id, r]))
}

/** Everything needed to answer "what is on the channel at this moment". */
export async function getChannelNow(at: Date = new Date()): Promise<{ channel: Channel; now: ChannelNow; videos: Map<string, VideoLite>; events: Map<string, EventLite> }> {
  const channel = await getChannel()
  // 3 hours back covers a live event that overruns its slot; 2 days ahead is plenty for "next".
  const slots = await loadSlots(channel.id, new Date(at.getTime() - 3 * HOUR), new Date(at.getTime() + 48 * HOUR))
  const fallbackVideoIds = await loadFallbackIds(channel.id)
  const videos = await loadVideosLite([...slots.map((s) => s.videoId).filter((x): x is string => !!x), ...fallbackVideoIds])
  const events = await loadEventsLite(slots.map((s) => s.liveEventId).filter((x): x is string => !!x))
  const now = resolveChannel({ now: at, slots, settings: settingsOf(channel), fallbackVideoIds, videos, events })
  return { channel, now, videos, events }
}

/** Videos an editor can put on the channel: approved or published, ready, with a valid clearance. */
export async function getSchedulableVideos(q: string, limit = 60) {
  const now = new Date()
  const conds = [
    or(eq(schema.videos.status, 'approved'), eq(schema.videos.status, 'published')),
    eq(schema.videos.provider, 'mux'),
    eq(schema.videos.mediaStatus, 'ready'),
    gt(schema.videos.durationSeconds, 0),
    sql`${schema.videos.rightsBasis} IS NOT NULL`,
    or(isNull(schema.videos.rightsValidUntil), gt(schema.videos.rightsValidUntil, now)),
  ]
  if (q) conds.push(like(schema.videos.title, `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`))
  return db
    .select({ id: schema.videos.id, title: schema.videos.title, durationSeconds: schema.videos.durationSeconds, status: schema.videos.status })
    .from(schema.videos)
    .where(and(...conds))
    .orderBy(sql`${schema.videos.updatedAt} DESC`)
    .limit(limit)
}

/** Public guide for one Lagos day (starting at `dayStart`). */
async function getChannelDayQuery(dayStart: Date) {
  const channel = await getChannel()
  const slots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + 24 * HOUR))
  const videos = await loadVideosLite(slots.map((s) => s.videoId).filter((x): x is string => !!x))
  const events = await loadEventsLite(slots.map((s) => s.liveEventId).filter((x): x is string => !!x))
  return { channel, entries: guideEntries(slots, videos, events, (v, at) => videoPlayability(v, at).ok) }
}

/** Shared for 30 s (cleared at once when the schedule is edited). */
export const getChannelDay = cached('getChannelDay', 30_000, getChannelDayQuery, { max: 30 })
