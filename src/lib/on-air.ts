/**
 * On-air graphics (decision D24): the Eye TV logo and lower thirds drawn over the player, for the channel and for
 * live events. Pure rules shared by the server, the player and the staff panel; the data lives in on-air-server.ts.
 */
import { z } from 'zod'

/** Same values as the database columns (kept here so the browser never imports the database schema). */
export const KINDS = ['name', 'topic', 'news'] as const
export type GraphicKind = (typeof KINDS)[number]
export type Corner = 'tl' | 'tr' | 'br'
export const CHANNEL_SCOPE = 'channel'

/** An uploaded picture used in place of the built-in one (D26). */
export type BrandImage = { url: string; width: number; height: number }
export type Brand = { logo: BrandImage | null; symbol: BrandImage | null }

/**
 * Logo width on the picture, in % of the picture's width for each step of the size setting. The built-in logo
 * (three times as wide as high) gives 0.75; other shapes get the same area, so square logos are not tiny and
 * long ones do not cross the screen.
 */
export const logoWidthPerSize = (image: { width: number; height: number } | null) =>
  image ? Math.min(1.1, Math.sqrt(0.1875 * (image.width / image.height))) : 0.75

export type LogoSettings = { look: 'colour' | 'white'; corner: Corner; size: number; opacity: number; image: BrandImage | null }
export type PublicGraphic = { id: string; kind: GraphicKind; kicker: string; line1: string; line2: string | null; hideAt: number | null }
export type OnAirState = {
  serverTime: number
  /** Ask again after this many milliseconds. */
  pollMs: number
  logo: LogoSettings | null
  autoNowNext: boolean
  graphic: PublicGraphic | null
}

export const KIND_LABELS: Record<GraphicKind, string> = { name: 'Name', topic: 'Headline', news: 'Breaking news' }
export const LINE_LABELS: Record<GraphicKind, [string, string]> = {
  name: ['Name', 'Title or place (optional)'],
  topic: ['Headline', 'Second line (optional)'],
  news: ['Breaking headline', 'Moving line at the bottom (optional; separate items with ;)'],
}
/** How long a lower third stays before it leaves by itself. 0 = until hidden. */
export const HOLD_OPTIONS = [0, 8, 15, 30, 60] as const

const line = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max, `Keep it under ${max} characters.`))

export const graphicSchema = z.object({
  kind: z.enum(KINDS),
  line1: line(90).refine((s) => s.length > 0, 'Write the first line.'),
  line2: line(200).transform((s) => s || null),
  holdSeconds: z.coerce.number().refine((n) => (HOLD_OPTIONS as readonly number[]).includes(n), 'Choose how long it stays.'),
})

export const logoSchema = z.object({
  logoOn: z.boolean(),
  logoLook: z.enum(['colour', 'white']),
  logoCorner: z.enum(['tl', 'tr', 'br']),
  logoSize: z.coerce.number().int().min(10).max(24),
  logoOpacity: z.coerce.number().int().min(35).max(100),
  autoNowNext: z.boolean(),
  burnLogo: z.boolean(),
})

type Row = { shownAt: Date | null; hideAt: Date | null }
export const isOnAir = (g: Row, now: number) => g.shownAt !== null && g.shownAt.getTime() <= now && (g.hideAt === null || g.hideAt.getTime() > now)

export function kickerFor(kind: GraphicKind, event: { city: string | null } | null): string {
  if (kind === 'news') return 'Breaking news'
  if (!event) return 'Eye TV'
  return event.city ? `Live from ${event.city}` : 'Live'
}

/** "a; b" → ["a", "b"], for the moving line. */
export const tickerItems = (line2: string | null) => (line2 ?? '').split(';').map((s) => s.trim()).filter(Boolean)

/**
 * How often viewers ask for the graphics. A small audience gets changes within about 5 seconds; as the audience
 * grows the interval stretches so all viewers together stay near `maxPerSecond` requests (shared hosting is the
 * limit, see PERFORMANCE.md).
 */
export const MIN_POLL_MS = 5_000
export const MAX_POLL_MS = 30_000
export function nextPollMs(requestsPerSecond: number, currentPollMs: number, maxPerSecond: number): number {
  const viewers = (requestsPerSecond * currentPollMs) / 1000
  return Math.round(Math.min(MAX_POLL_MS, Math.max(MIN_POLL_MS, (viewers / maxPerSecond) * 1000)))
}
