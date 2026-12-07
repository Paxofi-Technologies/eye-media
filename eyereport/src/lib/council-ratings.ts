import 'server-only'
import { and, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import { db, schema } from '@/db'
import { PUBLIC_STATUSES } from './moderation'
import { AREA_KEYS, type AreaKey, type RatingInput } from './ratings'

const t = schema.councilRatings

/** SQL for one rating's own average over the areas it rated (null when none). */
const rowMean = sql<number>`(${sql.join(
  AREA_KEYS.map((k) => sql`COALESCE(${t[k]}, 0)`),
  sql` + `,
)}) / NULLIF(${sql.join(
  AREA_KEYS.map((k) => sql`(${t[k]} IS NOT NULL)`),
  sql` + `,
)}, 0)`

const areaAverages = Object.fromEntries(AREA_KEYS.map((k) => [k, sql<string | null>`AVG(${t[k]})`])) as Record<AreaKey, SQL<string | null>>
const num = (v: unknown) => (v == null ? null : Number(v))

export function myRating(citizenId: string, state: string, council: string, month: string) {
  return db
    .select()
    .from(t)
    .where(and(eq(t.citizenId, citizenId), eq(t.state, state), eq(t.council, council), eq(t.month, month)))
    .limit(1)
    .then((r) => r[0] ?? null)
}

/** How many councils this citizen has rated in the month. */
export async function councilsRatedIn(citizenId: string, month: string): Promise<number> {
  const [r] = await db.select({ n: count() }).from(t).where(and(eq(t.citizenId, citizenId), eq(t.month, month)))
  return Number(r?.n ?? 0)
}

/** Saves or updates this month's rating. A new or changed comment goes back to moderation. */
export async function saveRating(citizenId: string, state: string, council: string, month: string, input: RatingInput) {
  const existing = await myRating(citizenId, state, council, month)
  const scores = Object.fromEntries(AREA_KEYS.map((k) => [k, input[k]])) as Record<AreaKey, number | null>
  const commentStatus = input.comment == null ? 'none' : existing && existing.comment === input.comment ? existing.commentStatus : 'pending'
  if (existing) {
    await db
      .update(t)
      .set({ ...scores, comment: input.comment, commentStatus, ...(commentStatus === 'pending' ? { commentReviewerId: null } : {}), updatedAt: new Date() })
      .where(eq(t.id, existing.id))
    return { updated: true }
  }
  await db.insert(t).values({ citizenId, state, council, month, ...scores, comment: input.comment, commentStatus })
  return { updated: false }
}

export type Score = { n: number; overall: number | null; areas: Record<AreaKey, number | null> }

/** A council's score over some months. `councils`: an LGA with its LCDAs counts them together. */
export async function councilScore(state: string, councils: string[], months: string[]): Promise<Score> {
  const [r] = await db
    .select({ n: count(), overall: sql<string | null>`AVG(${rowMean})`, ...areaAverages })
    .from(t)
    .where(and(eq(t.state, state), inArray(t.council, councils), inArray(t.month, months)))
  return {
    n: Number(r?.n ?? 0),
    overall: num(r?.overall),
    areas: Object.fromEntries(AREA_KEYS.map((k) => [k, num(r?.[k])])) as Record<AreaKey, number | null>,
  }
}

/** Approved comments, newest first. Never the author. */
export function approvedComments(state: string, councils: string[], limit = 10) {
  return db
    .select({ id: t.id, comment: t.comment, month: t.month, updatedAt: t.updatedAt })
    .from(t)
    .where(and(eq(t.state, state), inArray(t.council, councils), eq(t.commentStatus, 'approved')))
    .orderBy(desc(t.updatedAt))
    .limit(limit)
}

export type RankRow = { state: string; council: string; n: number; score: number | null }

/**
 * Each council's score over the months, for one area or overall. LCDAs are ranked on their own (they are councils
 * too); an LGA's figure here is its own ratings only.
 */
export async function scoresByCouncil(months: string[], states?: string[], area: AreaKey | 'overall' = 'overall'): Promise<RankRow[]> {
  const value = area === 'overall' ? sql<string | null>`AVG(${rowMean})` : sql<string | null>`AVG(${t[area]})`
  const counted = area === 'overall' ? count() : sql<number>`COUNT(${t[area]})`
  const rows = await db
    .select({ state: t.state, council: t.council, n: counted, score: value })
    .from(t)
    .where(and(inArray(t.month, months), states?.length ? inArray(t.state, states) : undefined))
    .groupBy(t.state, t.council)
  return rows.map((r) => ({ state: r.state, council: r.council, n: Number(r.n), score: num(r.score) }))
}

/** Public report figures per council: published (any public status) and passed on or resolved. */
export async function reportFigures(states?: string[]) {
  const r = schema.reports
  const rows = await db
    .select({
      state: r.state,
      council: r.council,
      published: count(),
      actedOn: sql<number>`SUM(${r.status} IN ('forwarded', 'resolved'))`,
    })
    .from(r)
    .where(and(inArray(r.status, [...PUBLIC_STATUSES]), states?.length ? inArray(r.state, states) : undefined))
    .groupBy(r.state, r.council)
  return new Map(rows.map((x) => [`${x.state}|${x.council}`, { published: Number(x.published), actedOn: Number(x.actedOn ?? 0) }]))
}

/* Staff: comment moderation. */

export function pendingComments(limit = 100) {
  return db
    .select({ id: t.id, state: t.state, council: t.council, month: t.month, comment: t.comment, updatedAt: t.updatedAt, ...Object.fromEntries(AREA_KEYS.map((k) => [k, t[k]])) })
    .from(t)
    .where(eq(t.commentStatus, 'pending'))
    .orderBy(t.updatedAt)
    .limit(limit)
}

export async function pendingCommentCount(): Promise<number> {
  const [r] = await db.select({ n: count() }).from(t).where(eq(t.commentStatus, 'pending'))
  return Number(r?.n ?? 0)
}
