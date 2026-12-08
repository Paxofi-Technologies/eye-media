import 'server-only'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import type { FactInput, FactKind, ImportRow } from './council-facts'

const f = schema.councilFacts
type Staff = { id: string | null; name: string }

/** Newest first: by the date it was true, then by when it was entered (a correction wins over the figure it fixes). */
const newest = (a: { asOf: string; createdAt: Date }, b: { asOf: string; createdAt: Date }) =>
  b.asOf.localeCompare(a.asOf) || b.createdAt.getTime() - a.createdAt.getTime()

export type ShownFact = { id: string; value: string; period: string | null; asOf: string; source: string; sourceUrl: string | null }

/**
 * The figures to show for a council: its current chairman and population, and up to 12 months of allocations (one
 * per month, the latest entry for each). Withdrawn figures are left out.
 */
export async function councilFigures(state: string, council: string) {
  const rows = await db
    .select()
    .from(f)
    .where(and(eq(f.state, state), eq(f.council, council), isNull(f.withdrawnAt)))
  const pick = (kind: FactKind): ShownFact | null => rows.filter((r) => r.kind === kind).sort(newest)[0] ?? null
  const byMonth = new Map<string, (typeof rows)[number]>()
  for (const r of rows.filter((x) => x.kind === 'allocation' && x.period).sort(newest)) if (!byMonth.has(r.period!)) byMonth.set(r.period!, r)
  const allocations = [...byMonth.values()].sort((a, b) => b.period!.localeCompare(a.period!)).slice(0, 12)
  return { chairman: pick('chairman'), population: pick('population'), allocations }
}

/** Everything ever entered for a council, withdrawn figures included, for staff. */
export function factHistory(state: string, council: string) {
  return db
    .select()
    .from(f)
    .where(and(eq(f.state, state), eq(f.council, council)))
    .orderBy(desc(f.createdAt))
    .limit(500)
}

export function recentFacts(limit = 30) {
  return db.select().from(f).orderBy(desc(f.createdAt)).limit(limit)
}

export async function addFact(by: Staff, state: string, council: string, v: FactInput) {
  await db.insert(f).values({ state, council, kind: v.kind, value: v.value, period: v.period, asOf: v.asOf, source: v.source, sourceUrl: v.sourceUrl, createdById: by.id, createdByName: by.name })
}

/** Saves a whole checked import at once: all rows, or none if anything fails. */
export async function importFacts(by: Staff, rows: ImportRow[]) {
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += 200) {
      await tx.insert(f).values(
        rows.slice(i, i + 200).map((v) => ({
          state: v.state,
          council: v.council,
          kind: v.kind,
          value: v.value,
          period: v.period,
          asOf: v.asOf,
          source: v.source,
          sourceUrl: v.sourceUrl,
          createdById: by.id,
          createdByName: by.name,
        })),
      )
    }
  })
}

/** Takes a wrong figure off the site. It stays in the history with the reason. */
export async function withdrawFact(id: string, reason: string) {
  const [row] = await db.select().from(f).where(and(eq(f.id, id), isNull(f.withdrawnAt))).limit(1)
  if (!row) return null
  await db.update(f).set({ withdrawnAt: new Date(), withdrawnReason: reason }).where(eq(f.id, id))
  return row
}
