import 'server-only'
import { and, gte, lt, sql } from 'drizzle-orm'
import { db, schema } from '@/db'
import { RecentItems, ViewingTally, type ItemInfo, type ViewingRow } from './viewing'

const FLUSH_MS = 15_000

type Store = { tally: ViewingTally; recent: RecentItems; timer: ReturnType<typeof setInterval> | null; flushing: boolean }

// One store per server process (kept on globalThis so dev reloads do not lose or double it).
const g = globalThis as unknown as { eyeViewing?: Store }
const store: Store = (g.eyeViewing ??= { tally: new ViewingTally(), recent: new RecentItems(), timer: null, flushing: false })

/** Called whenever the channel answer is built: remembers what is on air so beats can be checked. */
export function noteOnAir(key: string, info: ItemInfo, validUntil: number) {
  store.recent.note(key, info, validUntil)
}

/** Counts one beat. Returns false when the item is unknown (not on air recently), which the route refuses. */
export function recordBeat(sid: string, itemKey: string, at = Date.now()): boolean {
  const info = store.recent.get(itemKey, at)
  if (!info) return false
  store.tally.beat(sid, itemKey, info, at)
  startFlushing()
  return true
}

function startFlushing() {
  if (store.timer) return
  store.timer = setInterval(() => void flushViewing(), FLUSH_MS)
  store.timer.unref?.()
}

/** Adds the counts gathered since the last write to the database (several processes can add to the same row). */
export async function flushViewing() {
  if (store.flushing) return
  store.flushing = true
  const rows = store.tally.drain()
  store.recent.sweep(Date.now())
  try {
    if (rows.length) {
      await db
        .insert(schema.channelViewing)
        .values(rows)
        .onDuplicateKeyUpdate({ set: { viewers: sql`${schema.channelViewing.viewers} + VALUES(${schema.channelViewing.viewers})` } })
    }
  } catch (err) {
    store.tally.restore(rows)
    console.error('[viewing] write failed', err instanceof Error ? err.message : err)
  } finally {
    store.flushing = false
  }
}

/** Rows for a time range (UTC), for the analytics page. */
export async function viewingBetween(from: Date, to: Date): Promise<ViewingRow[]> {
  const v = schema.channelViewing
  return db
    .select({ minute: v.minute, itemKey: v.itemKey, title: v.title, state: v.state, viewers: v.viewers })
    .from(v)
    .where(and(gte(v.minute, from), lt(v.minute, to)))
    .orderBy(v.minute)
}
