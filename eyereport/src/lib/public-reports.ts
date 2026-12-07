import 'server-only'
import { and, asc, count, desc, eq, inArray, isNotNull, lte, sql, type SQL } from 'drizzle-orm'
import { db, schema } from '@/db'
import { PUBLIC_STATUSES } from './moderation'
import { PRECISE_LOCATION_M } from './location'

/**
 * What the public may see: reports whose status is Published, Forwarded or Resolved (SRS FR-03, FR-19). Never the
 * reporter's contact details, never the street address they typed (it can be their home), and never the exact phone
 * position: the map gets it rounded to about 1 km, and only when the phone knew it to within 1 km (D29, D38).
 */
const r = schema.reports
const isPublic = inArray(r.status, [...PUBLIC_STATUSES])

export const FEED_PAGE_SIZE = 20

export type FeedFilter = { state?: string; councils?: string[]; category?: string; page?: number }

function where(f: FeedFilter): SQL {
  const parts: SQL[] = [isPublic]
  if (f.state) parts.push(eq(r.state, f.state))
  if (f.councils?.length) parts.push(inArray(r.council, f.councils))
  if (f.category) parts.push(eq(schema.reportCategories.slug, f.category))
  return and(...parts)!
}

/** The first photo of each report, for the feed. */
async function firstPhotos(reportIds: string[]): Promise<Map<string, string>> {
  if (!reportIds.length) return new Map()
  const rows = await db
    .select({ reportId: schema.reportMedia.reportId, id: schema.reportMedia.id })
    .from(schema.reportMedia)
    .where(and(inArray(schema.reportMedia.reportId, reportIds), eq(schema.reportMedia.kind, 'photo')))
    .orderBy(asc(schema.reportMedia.sortOrder))
  const out = new Map<string, string>()
  for (const p of rows) if (p.reportId && !out.has(p.reportId)) out.set(p.reportId, p.id)
  return out
}

export async function publicFeed(f: FeedFilter) {
  const page = Math.max(1, Math.min(500, Math.floor(f.page ?? 1)))
  const rows = await db
    .select({
      id: r.id,
      reference: r.reference,
      title: r.title,
      description: r.description,
      status: r.status,
      agency: r.agency,
      state: r.state,
      council: r.council,
      area: r.area,
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      category: schema.reportCategories.name,
    })
    .from(r)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, r.categoryId))
    .where(where(f))
    .orderBy(desc(r.createdAt))
    .limit(FEED_PAGE_SIZE + 1)
    .offset((page - 1) * FEED_PAGE_SIZE)
  const items = rows.slice(0, FEED_PAGE_SIZE)
  const photos = await firstPhotos(items.map((i) => i.id))
  return { page, hasMore: rows.length > FEED_PAGE_SIZE, items: items.map((i) => ({ ...i, photo: photos.get(i.id) ?? null })) }
}

export type FeedItem = Awaited<ReturnType<typeof publicFeed>>['items'][number]

export async function publicReport(reference: string) {
  const [row] = await db
    .select({
      id: r.id,
      reference: r.reference,
      title: r.title,
      description: r.description,
      status: r.status,
      agency: r.agency,
      state: r.state,
      council: r.council,
      area: r.area,
      pollingUnit: r.pollingUnit,
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      showName: r.showName,
      citizenName: schema.citizens.name,
      category: schema.reportCategories.name,
    })
    .from(r)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, r.categoryId))
    .innerJoin(schema.citizens, eq(schema.citizens.id, r.citizenId))
    .where(and(eq(r.reference, reference), isPublic))
    .limit(1)
  if (!row) return null
  const photos = await db
    .select({ id: schema.reportMedia.id })
    .from(schema.reportMedia)
    .where(and(eq(schema.reportMedia.reportId, row.id), eq(schema.reportMedia.kind, 'photo')))
    .orderBy(asc(schema.reportMedia.sortOrder))
  const { citizenName, showName, ...rest } = row
  return { ...rest, byline: showName ? citizenName : 'EyeReport citizen', photos: photos.map((p) => p.id) }
}

/** Public report counts per council, e.g. for a state's council list. Key: `${state}|${council}`. */
export async function councilCounts(state?: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ state: r.state, council: r.council, n: count() })
    .from(r)
    .where(and(isPublic, isNotNull(r.council), state ? eq(r.state, state) : undefined))
    .groupBy(r.state, r.council)
  return new Map(rows.map((x) => [`${x.state}|${x.council}`, Number(x.n)]))
}

/** Public report counts per state. */
export async function stateCounts(): Promise<Map<string, number>> {
  const rows = await db.select({ state: r.state, n: count() }).from(r).where(isPublic).groupBy(r.state)
  return new Map(rows.map((x) => [x.state, Number(x.n)]))
}

export type MapPoint = { reference: string; title: string; category: string; lat: number; lng: number }

/** Map points: public reports with a precise phone location, rounded to 2 decimals (about 1 km). */
export async function mapPoints(f: Omit<FeedFilter, 'page' | 'category'> = {}): Promise<MapPoint[]> {
  const rows = await db
    .select({
      reference: r.reference,
      title: r.title,
      category: schema.reportCategories.name,
      lat: sql<string>`ROUND(${r.latitude}, 2)`,
      lng: sql<string>`ROUND(${r.longitude}, 2)`,
    })
    .from(r)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, r.categoryId))
    .where(and(where(f), isNotNull(r.latitude), isNotNull(r.longitude), lte(r.locationAccuracyM, PRECISE_LOCATION_M)))
    .orderBy(desc(r.createdAt))
    .limit(2000)
  return rows.map((x) => ({ reference: x.reference, title: x.title, category: x.category, lat: Number(x.lat), lng: Number(x.lng) }))
}

/** Categories that have public reports, for the feed filter. */
export async function publicCategories() {
  return db
    .selectDistinct({ slug: schema.reportCategories.slug, name: schema.reportCategories.name, sortOrder: schema.reportCategories.sortOrder })
    .from(r)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, r.categoryId))
    .where(isPublic)
    .orderBy(asc(schema.reportCategories.sortOrder))
}
