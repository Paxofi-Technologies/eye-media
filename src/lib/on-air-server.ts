import 'server-only'
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import type { OnAirGraphic } from '@/db/schema'
import { getChannel } from './channel'
import { STAMP_PATH, getBrand } from './brand'
import { cached } from './data-cache'
import { muxReady, type LogoOverlay } from './mux'
import { CHANNEL_SCOPE, MIN_POLL_MS, isOnAir, kickerFor, logoWidthPerSize, nextPollMs, type BrandImage, type LogoSettings, type OnAirState, type PublicGraphic } from './on-air'
import { isHttps, siteUrl } from './site'

/** Everything on air in one read, shared by all viewers for 2 seconds; staff changes clear it at once. */
const loadOnAir = cached('on-air', 2_000, async () => {
  const [channel, brand, shown, live] = await Promise.all([
    getChannel(),
    getBrand(),
    db.select().from(schema.onAirGraphics).where(isNotNull(schema.onAirGraphics.shownAt)),
    db
      .select({ id: schema.liveEvents.id, city: schema.liveEvents.city, logoBurned: schema.liveEvents.logoBurned })
      .from(schema.liveEvents)
      .where(eq(schema.liveEvents.status, 'live')),
  ])
  return { channel, brand, shown, live: new Map(live.map((e) => [e.id, e])) }
})

const g = globalThis as unknown as { eyeOnAirPoll?: { since: number; hits: number; pollMs: number } }
const WINDOW_MS = 5_000
function pollInterval(now: number): number {
  const s = (g.eyeOnAirPoll ??= { since: now, hits: 0, pollMs: MIN_POLL_MS })
  s.hits++
  if (now - s.since >= WINDOW_MS) {
    const max = Number(process.env.ON_AIR_MAX_RPS) || 25
    s.pollMs = nextPollMs(s.hits / ((now - s.since) / 1000), s.pollMs, max)
    s.since = now
    s.hits = 0
  }
  return s.pollMs
}

export const logoOf = (c: { logoOn: boolean; logoLook: LogoSettings['look']; logoCorner: LogoSettings['corner']; logoSize: number; logoOpacity: number }, image: BrandImage | null): LogoSettings | null =>
  c.logoOn ? { look: c.logoLook, corner: c.logoCorner, size: c.logoSize, opacity: c.logoOpacity, image } : null

/**
 * What to draw over a player. `eventId` is the live event being watched; `channel` means the Eye TV channel.
 * On the channel, the channel's own lower third (breaking news) wins over the event's. Graphics of an event that
 * is not on air are never returned: they may be unpublished preparation.
 */
export async function getOnAir(target: { channel: boolean; eventId: string | null }): Promise<OnAirState> {
  const { channel, brand, shown, live } = await loadOnAir()
  const now = Date.now()
  const event = target.eventId ? (live.get(target.eventId) ?? null) : null
  const pick = (scope: string): PublicGraphic | null => {
    const row = shown.find((r) => r.scope === scope && isOnAir(r, now))
    return row
      ? { id: row.id, kind: row.kind, kicker: kickerFor(row.kind, scope === CHANNEL_SCOPE ? null : event), line1: row.line1, line2: row.line2, hideAt: row.hideAt?.getTime() ?? null }
      : null
  }
  return {
    serverTime: now,
    pollMs: pollInterval(now),
    logo: event?.logoBurned ? null : logoOf(channel, brand.logo),
    autoNowNext: channel.autoNowNext,
    graphic: (target.channel ? pick(CHANNEL_SCOPE) : null) ?? (event ? pick(event.id) : null),
  }
}

/* ---------------- staff side ---------------- */

export const listGraphics = (scope: string): Promise<OnAirGraphic[]> =>
  db.select().from(schema.onAirGraphics).where(eq(schema.onAirGraphics.scope, scope)).orderBy(asc(schema.onAirGraphics.createdAt))

/** Takes whatever is on air in a scope off air. */
export async function clearGraphics(...scopes: string[]): Promise<void> {
  await db
    .update(schema.onAirGraphics)
    .set({ shownAt: null, hideAt: null })
    .where(and(inArray(schema.onAirGraphics.scope, scopes), isNotNull(schema.onAirGraphics.shownAt)))
}

/** Mux must be able to fetch the image from this site (the test suite uses a stand-in Mux). */
export const canBurnLogo = () => muxReady() && (isHttps() || Boolean(process.env.MUX_API_BASE))

/** Logo for Mux to stamp into a new live stream, or null when that is off. */
export async function burnedLogo(): Promise<LogoOverlay | null> {
  const [c, brand] = await Promise.all([getChannel(), getBrand()])
  if (!c.burnLogo || !c.logoOn || !canBurnLogo()) return null
  // One fixed address: Mux fetches it at the start of each broadcast, so a stream prepared earlier gets the current logo.
  return { url: siteUrl() + STAMP_PATH, corner: c.logoCorner, widthPercent: Math.round(c.logoSize * logoWidthPerSize(brand.logo)), opacity: c.logoOpacity }
}
