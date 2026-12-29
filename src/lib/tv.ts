import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, isNotNull, like, lt, ne, notInArray, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/mysql-core'
import { db, schema } from '@/db'
import { cached } from './data-cache'

const { videos, videoCategories: cats } = schema

// Only columns that are safe to show the public. Never select submitter/moderation data here.
const cardColumns = {
  id: videos.id,
  slug: videos.slug,
  title: videos.title,
  summary: videos.summary,
  provider: videos.provider,
  providerRef: videos.providerRef,
  // Public playback id only: the private id must never be selected by a public query.
  muxPublicPlaybackId: videos.muxPublicPlaybackId,
  mediaStatus: videos.mediaStatus,
  thumbnailUrl: videos.thumbnailUrl,
  durationSeconds: videos.durationSeconds,
  reporterName: videos.reporterName,
  verified: videos.verified,
  publishedAt: videos.publishedAt,
  categoryName: cats.name,
  categorySlug: cats.slug,
}

export type VideoCard = {
  id: string
  slug: string
  title: string
  summary: string | null
  provider: 'youtube' | 'upload' | 'mux'
  providerRef: string | null
  muxPublicPlaybackId: string | null
  mediaStatus: 'ready' | 'processing' | 'errored'
  thumbnailUrl: string | null
  durationSeconds: number | null
  reporterName: string | null
  verified: boolean
  publishedAt: Date | null
  categoryName: string | null
  categorySlug: string | null
}

const isPublished = eq(videos.status, 'published')

function cardQuery() {
  return db.select(cardColumns).from(videos).leftJoin(cats, eq(cats.id, videos.categoryId))
}

async function getCategoriesWithCountsQuery() {
  return db
    .select({
      id: cats.id,
      slug: cats.slug,
      name: cats.name,
      count: sql<number>`coalesce(sum(case when ${videos.status} = 'published' then 1 else 0 end), 0)`.mapWith(Number),
    })
    .from(cats)
    .leftJoin(videos, eq(videos.categoryId, cats.id))
    .groupBy(cats.id)
    .orderBy(asc(cats.sortOrder), asc(cats.name))
}

async function getCategoriesQuery() {
  return db.select().from(cats).orderBy(asc(cats.sortOrder), asc(cats.name))
}

async function getFeaturedQuery(): Promise<VideoCard | null> {
  const rows = await cardQuery()
    .where(and(isPublished, eq(videos.featured, true)))
    .orderBy(desc(videos.publishedAt))
    .limit(1)
  return rows[0] ?? null
}

async function getLatestQuery(limit: number, excludeId?: string): Promise<VideoCard[]> {
  return cardQuery()
    .where(excludeId ? and(isPublished, ne(videos.id, excludeId)) : isPublished)
    .orderBy(desc(videos.publishedAt))
    .limit(limit)
}

async function getEditorsPicksQuery(limit: number): Promise<VideoCard[]> {
  return cardQuery()
    .where(and(isPublished, eq(videos.editorsPick, true)))
    .orderBy(desc(videos.publishedAt))
    .limit(limit)
}

/** Episodes of a programme that are on the website. */
async function getProgrammeVideosQuery(programmeId: string, limit: number): Promise<VideoCard[]> {
  return cardQuery()
    .where(and(isPublished, eq(videos.programmeId, programmeId)))
    .orderBy(desc(videos.publishedAt))
    .limit(limit)
}

async function getPublishedVideoQuery(slug: string) {
  const rows = await db
    .select({
      ...cardColumns,
      description: videos.description,
      location: videos.location,
      tags: videos.tags,
      viewCount: videos.viewCount,
      categoryId: videos.categoryId,
      reporterTitle: schema.users.title,
    })
    .from(videos)
    .leftJoin(cats, eq(cats.id, videos.categoryId))
    .leftJoin(schema.users, eq(schema.users.id, videos.reporterId))
    .where(and(isPublished, eq(videos.slug, slug)))
    .limit(1)
  return rows[0] ?? null
}

// View counts are gathered in memory and written every few seconds: one UPDATE per video per flush instead of one
// per page view, so a story going viral does not queue writes on the same row.
const VIEW_FLUSH_MS = 10_000
const gv = globalThis as unknown as { eyeViews?: { pending: Map<string, number>; timer: ReturnType<typeof setInterval> | null } }
const views = (gv.eyeViews ??= { pending: new Map(), timer: null })

export async function recordView(id: string) {
  views.pending.set(id, (views.pending.get(id) ?? 0) + 1)
  if (!views.timer) {
    views.timer = setInterval(() => void flushViews(), VIEW_FLUSH_MS)
    views.timer.unref?.()
  }
}

export async function flushViews() {
  if (!views.pending.size) return
  const batch = [...views.pending]
  views.pending.clear()
  for (const [id, n] of batch) {
    try {
      await db
        .update(videos)
        .set({ viewCount: sql`${videos.viewCount} + ${n}` })
        .where(eq(videos.id, id))
    } catch (err) {
      views.pending.set(id, (views.pending.get(id) ?? 0) + n)
      console.error('[views] write failed', err instanceof Error ? err.message : err)
      return
    }
  }
}

async function getRelatedQuery(video: { id: string; categoryId: string | null }, limit: number) {
  const sameCategory = video.categoryId
    ? await cardQuery()
        .where(and(isPublished, ne(videos.id, video.id), eq(videos.categoryId, video.categoryId)))
        .orderBy(desc(videos.publishedAt))
        .limit(limit)
    : []
  if (sameCategory.length >= limit) return sameCategory
  const fill = await cardQuery()
    .where(
      and(
        isPublished,
        ne(videos.id, video.id),
        sameCategory.length ? notInArray(videos.id, sameCategory.map((v) => v.id)) : undefined,
      ),
    )
    .orderBy(desc(videos.publishedAt))
    .limit(limit - sameCategory.length)
  return [...sameCategory, ...fill]
}

export const DATE_RANGES = { '7d': 7, '30d': 30, all: null } as const
export type DateRange = keyof typeof DATE_RANGES
export const PAGE_SIZE = 10

async function searchVideosQuery(params: {
  q: string
  categories: string[]
  verifiedOnly: boolean
  range: DateRange
  page: number
}) {
  const conditions = [isPublished]
  const q = params.q.trim().slice(0, 100)
  if (q) {
    // Escape LIKE wildcards so user input is matched literally.
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
    conditions.push(
      // utf8mb4_unicode_ci collation makes LIKE case- and accent-insensitive.
      or(like(videos.title, pattern), like(videos.summary, pattern), like(videos.description, pattern))!,
    )
  }
  if (params.categories.length) conditions.push(inArray(cats.slug, params.categories))
  if (params.verifiedOnly) conditions.push(eq(videos.verified, true))
  const days = DATE_RANGES[params.range]
  if (days) conditions.push(gte(videos.publishedAt, new Date(Date.now() - days * 86_400_000)))

  const where = and(...conditions)
  const [rows, [total]] = await Promise.all([
    cardQuery()
      .where(where)
      .orderBy(desc(videos.publishedAt))
      .limit(PAGE_SIZE)
      .offset((params.page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(videos).leftJoin(cats, eq(cats.id, videos.categoryId)).where(where),
  ])
  return { rows, total: total?.n ?? 0 }
}

/* ------------------------------------------------------------------ */
/* Live events (any number may be live at once)                         */
/* ------------------------------------------------------------------ */

const ev = schema.liveEvents
const replay = alias(videos, 'replay')

const eventColumns = {
  id: ev.id,
  title: ev.title,
  description: ev.description,
  city: ev.city,
  venue: ev.venue,
  provider: ev.provider,
  providerRef: ev.providerRef,
  // Public playback id only; it exists only while the event is on air.
  muxPublicPlaybackId: ev.muxPublicPlaybackId,
  status: ev.status,
  featured: ev.featured,
  startsAt: ev.startsAt,
  endsAt: ev.endsAt,
  startedAt: ev.startedAt,
  categoryName: cats.name,
  // Only a *published* replay is linked publicly.
  replaySlug: sql<string | null>`case when ${replay.status} = 'published' then ${replay.slug} else null end`,
}

export type PublicLiveEvent = Awaited<ReturnType<typeof getLiveEventsQuery>>[number]

function eventQuery() {
  return db
    .select(eventColumns)
    .from(ev)
    .leftJoin(cats, eq(cats.id, ev.categoryId))
    .leftJoin(replay, eq(replay.id, ev.replayVideoId))
}

/** Every event currently on air; featured first. */
async function getLiveEventsQuery() {
  return eventQuery()
    .where(and(eq(ev.status, 'live'), isNotNull(ev.muxPublicPlaybackId)))
    .orderBy(desc(ev.featured), asc(ev.startedAt))
}

async function getLiveEventQuery(id: string) {
  const rows = await eventQuery().where(eq(ev.id, id)).limit(1)
  return rows[0] ?? null
}

/** Live now plus what is coming up next (used by the home and live pages). */
async function getUpcomingEventsQuery(limit: number) {
  return eventQuery()
    .where(
      or(
        eq(ev.status, 'live'),
        and(eq(ev.status, 'scheduled'), gte(ev.startsAt, new Date(Date.now() - 60 * 60 * 1000))),
      ),
    )
    .orderBy(desc(eq(ev.status, 'live')), asc(ev.startsAt))
    .limit(limit)
}

/** All events whose start falls inside [start, end), optionally for one city. */
async function getScheduleForRangeQuery(start: Date, end: Date, city: string | null) {
  const conds = [gte(ev.startsAt, start), lt(ev.startsAt, end)]
  if (city) conds.push(eq(ev.city, city))
  return eventQuery()
    .where(and(...conds))
    .orderBy(asc(ev.startsAt))
    .limit(200)
}

async function getScheduleCitiesQuery() {
  const rows = await db
    .selectDistinct({ city: ev.city })
    .from(ev)
    .where(isNotNull(ev.city))
    .orderBy(asc(ev.city))
  return rows.map((r) => r.city!).filter(Boolean)
}

export async function getSitemapEntries() {
  return db
    .select({ slug: videos.slug, updatedAt: videos.updatedAt })
    .from(videos)
    .where(isPublished)
    .orderBy(desc(videos.publishedAt))
    .limit(5000)
}

/* Shared, short-lived copies of the public reads above (see data-cache.ts). Live-event data is kept briefly */
/* because a broadcast can start or stop at any moment (Mux webhooks also clear it at once). */
export const getCategoriesWithCounts = cached('getCategoriesWithCounts', 60_000, getCategoriesWithCountsQuery)
export const getCategories = cached('getCategories', 60_000, getCategoriesQuery)
export const getFeatured = cached('getFeatured', 30_000, getFeaturedQuery)
export const getLatest = cached('getLatest', 30_000, getLatestQuery)
export const getEditorsPicks = cached('getEditorsPicks', 30_000, getEditorsPicksQuery)
export const getProgrammeVideos = cached('getProgrammeVideos', 30_000, getProgrammeVideosQuery)
export const getPublishedVideo = cached('getPublishedVideo', 30_000, getPublishedVideoQuery, { max: 500 })
export const getRelated = cached('getRelated', 30_000, getRelatedQuery, { max: 500 })
export const searchVideos = cached('searchVideos', 30_000, searchVideosQuery, { max: 300 })
export const getLiveEvents = cached('getLiveEvents', 10_000, getLiveEventsQuery)
export const getLiveEvent = cached('getLiveEvent', 10_000, getLiveEventQuery, { max: 200 })
export const getUpcomingEvents = cached('getUpcomingEvents', 10_000, getUpcomingEventsQuery)
export const getScheduleForRange = cached('getScheduleForRange', 30_000, getScheduleForRangeQuery, { max: 200 })
export const getScheduleCities = cached('getScheduleCities', 60_000, getScheduleCitiesQuery)
