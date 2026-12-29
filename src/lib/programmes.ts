import 'server-only'
import { asc, count, desc, eq, inArray, max } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getChannel, loadEventsLite, loadSlots, loadVideosLite, videoCols } from './channel'
import { videoPlayability } from './channel-core'
import { guideEntries } from './channel-payload'
import { cached } from './data-cache'
import { dayBlocks, timetableGuide, type DayGuideEntry, type Episode, type Programme, type TimetableBlock } from './timetable'

/** Programmes in their order, hidden ones included (staff see those). */
export async function loadProgrammes(): Promise<Programme[]> {
  const p = schema.programmes
  return db
    .select({ id: p.id, slug: p.slug, name: p.name, description: p.description, colour: p.colour, isNews: p.isNews, active: p.active, position: p.position })
    .from(p)
    .orderBy(asc(p.position), asc(p.name))
}

export async function loadTimetable(): Promise<{ blocks: TimetableBlock[]; programmes: Programme[]; byId: Map<string, Programme> }> {
  const channel = await getChannel()
  const b = schema.timetableBlocks
  const [blocks, programmes] = await Promise.all([
    db.select({ id: b.id, startMinute: b.startMinute, programmeId: b.programmeId, name: b.name, mode: b.mode }).from(b).where(eq(b.channelId, channel.id)),
    loadProgrammes(),
  ])
  return { blocks, programmes, byId: new Map(programmes.map((p) => [p.id, p])) }
}

/** Shared by every viewer; cleared at once when staff change a programme or the timetable. */
export const getTimetable = cached('getTimetable', 30_000, loadTimetable)

async function broadcastDayQuery(dayStart: Date) {
  const { blocks: rows, byId } = await getTimetable()
  const channel = await getChannel()
  const blocks = dayBlocks(rows, byId, dayStart)
  const slots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + 24 * 3_600_000))
  const [videos, events] = await Promise.all([
    loadVideosLite(slots.map((s) => s.videoId).filter((x): x is string => !!x)),
    loadEventsLite(slots.map((s) => s.liveEventId).filter((x): x is string => !!x)),
  ])
  return { blocks, slots, videos, byId, entries: guideEntries(slots, videos, events, (v, at) => videoPlayability(v, at).ok) }
}
const getBroadcastDay = cached('getBroadcastDay', 30_000, broadcastDayQuery, { max: 30 })

/** The public guide for the broadcast day that starts at `dayStart` (06:00 Lagos time). */
export async function getDayGuide(dayStart: Date, now: Date): Promise<DayGuideEntry[]> {
  const d = await getBroadcastDay(dayStart)
  return timetableGuide({ blocks: d.blocks, slots: d.slots, entries: d.entries, videos: d.videos, programmes: d.byId, now })
}

/** Every video that belongs to a programme, newest first, with the last time it was put on the schedule. */
export async function loadEpisodes(): Promise<Episode[]> {
  const v = schema.videos
  const rows = await db
    .select({ ...videoCols, createdAt: v.createdAt })
    .from(v)
    .innerJoin(schema.programmes, eq(schema.programmes.id, v.programmeId))
    .where(inArray(v.status, ['approved', 'published']))
    .orderBy(desc(v.createdAt))
    .limit(3000)
  const s = schema.channelSlots
  const used = await db.select({ videoId: s.videoId, at: max(s.startsAt) }).from(s).innerJoin(v, eq(v.id, s.videoId)).groupBy(s.videoId)
  const last = new Map(used.map((u) => [u.videoId, u.at]))
  return rows.map((r) => ({ ...r, lastScheduled: last.get(r.id) ?? null }))
}

export async function countEpisodes(): Promise<Map<string, number>> {
  const v = schema.videos
  const rows = await db.select({ id: v.programmeId, n: count() }).from(v).groupBy(v.programmeId)
  return new Map(rows.filter((r) => r.id).map((r) => [r.id!, r.n]))
}
