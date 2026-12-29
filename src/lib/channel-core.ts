/**
 * Eye TV linear channel: the pure rules (no database, no clock of its own) so they can be tested exhaustively.
 * Everything that decides "what is on now" lives here; src/lib/channel.ts only loads the data.
 * Lagos time is UTC+1 all year (no daylight saving), which keeps the day maths simple.
 */

export const LAGOS_OFFSET_MS = 60 * 60 * 1000
const MIN = 60_000
const DAY = 24 * 60 * MIN

export type ChannelSettings = {
  onAirStart: string
  onAirEnd: string
  startingSoonMinutes: number
  offAirMessage: string | null
}

export type SlotLite = {
  id: string
  kind: 'video' | 'live_event'
  videoId: string | null
  liveEventId: string | null
  startsAt: Date
  endsAt: Date
  pinned: boolean
}

export type VideoLite = {
  id: string
  title: string
  status: string
  mediaStatus: string
  provider: string
  muxPrivatePlaybackId: string | null
  durationSeconds: number | null
  rightsBasis: string | null
  rightsValidUntil: Date | null
  programmeId?: string | null
}

export type EventLite = { id: string; title: string; status: 'scheduled' | 'live' | 'ended' | 'cancelled' }

/* ---------------- Lagos time helpers ---------------- */

/** "HH:MM" (24:00 allowed) → minutes since midnight, or null if invalid. */
export function parseHm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (min > 59 || h > 24 || (h === 24 && min !== 0)) return null
  return h * 60 + min
}

export function minutesOfLagosDay(at: Date): number {
  const d = new Date(at.getTime() + LAGOS_OFFSET_MS)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** The UTC instant at which the Lagos day containing `at` begins. */
export function lagosDayStart(at: Date): Date {
  const shifted = at.getTime() + LAGOS_OFFSET_MS
  return new Date(shifted - (((shifted % DAY) + DAY) % DAY) - LAGOS_OFFSET_MS)
}

/** "YYYY-MM-DD" (a Lagos calendar date) → the UTC instant its day begins, or null if invalid. */
export function lagosDateToStart(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return null
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - LAGOS_OFFSET_MS
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return null
  // Reject dates like 2026-02-30 that JS would roll over.
  const back = new Date(t + LAGOS_OFFSET_MS).toISOString().slice(0, 10)
  return back === date ? d : null
}

export function lagosDateString(at: Date): string {
  return new Date(at.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10)
}

export function addDays(dayStart: Date, days: number): Date {
  return new Date(dayStart.getTime() + days * DAY)
}

export function formatHm(at: Date): string {
  const m = minutesOfLagosDay(at)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/* ---------------- On-air window ---------------- */

export function isWithinOnAir(settings: Pick<ChannelSettings, 'onAirStart' | 'onAirEnd'>, at: Date): boolean {
  const s = parseHm(settings.onAirStart) ?? 0
  const e = parseHm(settings.onAirEnd) ?? 1440
  const m = minutesOfLagosDay(at)
  if (s === e) return true // equal start and end means round the clock
  if (s < e) return m >= s && m < e
  return m >= s || m < e // wraps past midnight
}

/** The next instant at or after `from` when the channel goes on air (null if it is always on air). */
export function nextOnAirStart(settings: Pick<ChannelSettings, 'onAirStart' | 'onAirEnd'>, from: Date): Date | null {
  const s = parseHm(settings.onAirStart) ?? 0
  const e = parseHm(settings.onAirEnd) ?? 1440
  if (s === e) return null
  const today = lagosDayStart(from)
  const candidate = new Date(today.getTime() + s * MIN)
  return candidate.getTime() > from.getTime() ? candidate : new Date(candidate.getTime() + DAY)
}

/** On-air segments (as minutes from the start of the Lagos day) that fall inside one day. */
export function onAirSegments(settings: Pick<ChannelSettings, 'onAirStart' | 'onAirEnd'>): [number, number][] {
  const s = parseHm(settings.onAirStart) ?? 0
  const e = parseHm(settings.onAirEnd) ?? 1440
  if (s === e) return [[0, 1440]]
  if (s < e) return [[s, e]]
  return [
    [0, e],
    [s, 1440],
  ]
}

/* ---------------- Can a video be on the channel? ---------------- */

export type Playability = { ok: true } | { ok: false; reason: 'not_approved' | 'processing' | 'no_media' | 'no_duration' | 'not_cleared' | 'rights_expired' }

/** `at` is when it would air (the end of its slot is the strictest moment to check the clearance). */
export function videoPlayability(video: VideoLite, at: Date): Playability {
  if (video.status !== 'approved' && video.status !== 'published') return { ok: false, reason: 'not_approved' }
  if (video.provider !== 'mux' || !video.muxPrivatePlaybackId) return { ok: false, reason: 'no_media' }
  if (video.mediaStatus !== 'ready') return { ok: false, reason: 'processing' }
  if (!video.durationSeconds || video.durationSeconds <= 0) return { ok: false, reason: 'no_duration' }
  if (!video.rightsBasis) return { ok: false, reason: 'not_cleared' }
  if (video.rightsValidUntil && video.rightsValidUntil.getTime() <= at.getTime()) return { ok: false, reason: 'rights_expired' }
  return { ok: true }
}

export const PLAYABILITY_TEXT: Record<Exclude<Playability, { ok: true }>['reason'], string> = {
  not_approved: 'Not approved (only approved or published videos can air)',
  processing: 'Video is still processing',
  no_media: 'No playable video attached',
  no_duration: 'Duration not known yet',
  not_cleared: 'No broadcast clearance recorded',
  rights_expired: 'Broadcast clearance has expired',
}

/* ---------------- What is on now ---------------- */

export type NextInfo = { startsAt: Date; kind: 'video' | 'live_event'; videoId: string | null; liveEventId: string | null }

export type ChannelNow =
  | { state: 'program'; slotId: string; videoId: string; offsetSeconds: number; startsAt: Date; endsAt: Date; next: NextInfo | null; validUntil: Date }
  | { state: 'live'; liveEventId: string; slotId: string | null; endsAt: Date | null; next: NextInfo | null; validUntil: Date }
  | { state: 'starting_soon'; liveEventId: string; startsAt: Date; next: NextInfo | null; validUntil: Date }
  | {
      state: 'fallback'
      reason: 'gap' | 'unavailable' | 'event_not_live'
      videoId: string | null
      offsetSeconds: number
      endsAt: Date | null
      next: NextInfo | null
      validUntil: Date
    }
  | { state: 'off_air'; nextOnAirAt: Date | null; message: string | null; next: NextInfo | null; validUntil: Date }

export type ResolveInput = {
  now: Date
  slots: SlotLite[] // any order
  settings: ChannelSettings
  fallbackVideoIds: string[] // in playlist order
  videos: Map<string, VideoLite>
  events: Map<string, EventLite>
}

/** How long a live state stays valid before a client should ask again. */
export const LIVE_RECHECK_MS = 20_000
/** A live event that runs past its slot keeps the channel until it ends, up to this long. */
export const OVERRUN_LIMIT_MS = 3 * 60 * 60_000

export function resolveChannel(input: ResolveInput): ChannelNow {
  const { now, settings } = input
  const t = now.getTime()
  const slots = [...input.slots].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const nextAfter = (from: number): NextInfo | null => {
    const s = slots.find((x) => x.startsAt.getTime() > from)
    return s ? { startsAt: s.startsAt, kind: s.kind, videoId: s.videoId, liveEventId: s.liveEventId } : null
  }

  const fallback = (reason: 'gap' | 'unavailable' | 'event_not_live', limit: number | null): ChannelNow => {
    const next = nextAfter(t)
    const bound = Math.min(...[limit, next?.startsAt.getTime()].filter((x): x is number => x != null), Number.MAX_SAFE_INTEGER)
    const pick = pickFallback(input, now)
    if (!pick) return { state: 'fallback', reason, videoId: null, offsetSeconds: 0, endsAt: null, next, validUntil: new Date(Math.min(bound, t + 60_000)) }
    return {
      state: 'fallback',
      reason,
      videoId: pick.videoId,
      offsetSeconds: pick.offsetSeconds,
      endsAt: pick.endsAt,
      next,
      validUntil: new Date(Math.min(bound, pick.endsAt.getTime())),
    }
  }

  const covering = slots.find((s) => s.startsAt.getTime() <= t && t < s.endsAt.getTime())
  if (covering) {
    if (covering.kind === 'video' && covering.videoId) {
      const v = input.videos.get(covering.videoId)
      if (v && videoPlayability(v, now).ok) {
        return {
          state: 'program',
          slotId: covering.id,
          videoId: v.id,
          offsetSeconds: Math.max(0, Math.floor((t - covering.startsAt.getTime()) / 1000)),
          startsAt: covering.startsAt,
          endsAt: covering.endsAt,
          next: nextAfter(t),
          validUntil: covering.endsAt,
        }
      }
      return fallback('unavailable', covering.endsAt.getTime())
    }
    if (covering.kind === 'live_event' && covering.liveEventId) {
      const ev = input.events.get(covering.liveEventId)
      if (ev?.status === 'live') {
        return { state: 'live', liveEventId: ev.id, slotId: covering.id, endsAt: covering.endsAt, next: nextAfter(t), validUntil: new Date(Math.min(covering.endsAt.getTime(), t + LIVE_RECHECK_MS)) }
      }
      if (ev?.status === 'scheduled') {
        const soonUntil = covering.startsAt.getTime() + settings.startingSoonMinutes * MIN
        if (t < soonUntil) {
          return { state: 'starting_soon', liveEventId: ev.id, startsAt: covering.startsAt, next: nextAfter(t), validUntil: new Date(Math.min(soonUntil, t + LIVE_RECHECK_MS)) }
        }
      }
      return fallback('event_not_live', covering.endsAt.getTime())
    }
    return fallback('unavailable', covering.endsAt.getTime())
  }

  // A live event that is still on air after its slot ended keeps the channel (up to a limit), so a broadcast is not cut off.
  const overrun = slots
    .filter((s) => s.kind === 'live_event' && s.liveEventId && s.endsAt.getTime() <= t && t - s.endsAt.getTime() < OVERRUN_LIMIT_MS)
    .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0]
  if (overrun) {
    const ev = input.events.get(overrun.liveEventId!)
    if (ev?.status === 'live') {
      return { state: 'live', liveEventId: ev.id, slotId: overrun.id, endsAt: null, next: nextAfter(t), validUntil: new Date(t + LIVE_RECHECK_MS) }
    }
  }

  if (isWithinOnAir(settings, now)) return fallback('gap', null)

  const nextOn = nextOnAirStart(settings, now)
  const next = nextAfter(t)
  const candidates = [nextOn?.getTime(), next?.startsAt.getTime()].filter((x): x is number => x != null)
  return {
    state: 'off_air',
    nextOnAirAt: nextOn,
    message: settings.offAirMessage,
    next,
    validUntil: new Date(candidates.length ? Math.min(...candidates) : t + 5 * MIN),
  }
}

/** The fallback playlist loops forever; its position depends only on the clock, so every viewer sees the same item. */
export function pickFallback(input: Pick<ResolveInput, 'fallbackVideoIds' | 'videos'>, now: Date): { videoId: string; offsetSeconds: number; endsAt: Date } | null {
  const items = input.fallbackVideoIds
    .map((id) => input.videos.get(id))
    .filter((v): v is VideoLite => Boolean(v) && videoPlayability(v!, now).ok)
  const total = items.reduce((sum, v) => sum + (v.durationSeconds ?? 0), 0)
  if (!items.length || total <= 0) return null
  const nowSec = Math.floor(now.getTime() / 1000)
  let pos = nowSec % total
  for (const v of items) {
    const d = v.durationSeconds ?? 0
    if (pos < d) return { videoId: v.id, offsetSeconds: pos, endsAt: new Date((nowSec + (d - pos)) * 1000) }
    pos -= d
  }
  return null
}

/* ---------------- Editing the schedule ---------------- */

export type SlotUpdate = { id: string; startsAt: Date; endsAt: Date }

export function overlaps(a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }): boolean {
  return a.startsAt.getTime() < b.endsAt.getTime() && a.endsAt.getTime() > b.startsAt.getTime()
}

/** Where "add after the last item" starts on a day: the end of the day's last slot, or the on-air start. */
export function appendStart(slots: SlotLite[], dayStart: Date, settings: Pick<ChannelSettings, 'onAirStart'>): Date {
  const dayEnd = dayStart.getTime() + DAY
  const onDay = slots.filter((s) => s.startsAt.getTime() >= dayStart.getTime() && s.startsAt.getTime() < dayEnd)
  if (onDay.length) return new Date(Math.max(...onDay.map((s) => s.endsAt.getTime())))
  return new Date(dayStart.getTime() + (parseHm(settings.onAirStart) ?? 0) * MIN)
}

/** After removing a slot, pull the chained (back-to-back, unpinned) slots that followed it earlier. */
export function closeGapAfterRemoval(slots: SlotLite[], removedId: string): SlotUpdate[] {
  const sorted = [...slots].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  const i = sorted.findIndex((s) => s.id === removedId)
  if (i < 0) return []
  const removed = sorted[i]!
  const dur = removed.endsAt.getTime() - removed.startsAt.getTime()
  const updates: SlotUpdate[] = []
  let lastEnd = removed.endsAt.getTime()
  for (let j = i + 1; j < sorted.length; j++) {
    const cur = sorted[j]!
    if (cur.pinned || cur.startsAt.getTime() !== lastEnd) break
    lastEnd = cur.endsAt.getTime()
    updates.push({ id: cur.id, startsAt: new Date(cur.startsAt.getTime() - dur), endsAt: new Date(cur.endsAt.getTime() - dur) })
  }
  return updates
}

export type SwapResult = { ok: true; updates: SlotUpdate[] } | { ok: false; message: string }

/** Move a slot up (earlier) or down (later) by swapping it with its neighbour; both must be chained and unpinned. */
export function swapWithNeighbour(slots: SlotLite[], id: string, direction: 'up' | 'down'): SwapResult {
  const sorted = [...slots].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  const i = sorted.findIndex((s) => s.id === id)
  if (i < 0) return { ok: false, message: 'That item is no longer in the schedule.' }
  const j = direction === 'up' ? i - 1 : i + 1
  const other = sorted[j]
  if (!other) return { ok: false, message: direction === 'up' ? 'It is already the first item.' : 'It is already the last item.' }
  const [first, second] = i < j ? [sorted[i]!, other] : [other, sorted[i]!]
  if (first.pinned || second.pinned) return { ok: false, message: 'Pinned items (live events and items placed at an exact time) cannot be moved. Remove it and add it again at the new time.' }
  if (first.endsAt.getTime() !== second.startsAt.getTime()) return { ok: false, message: 'These two items are not back to back, so they cannot swap places.' }
  const d1 = first.endsAt.getTime() - first.startsAt.getTime()
  const d2 = second.endsAt.getTime() - second.startsAt.getTime()
  const start = first.startsAt.getTime()
  return {
    ok: true,
    updates: [
      { id: second.id, startsAt: new Date(start), endsAt: new Date(start + d2) },
      { id: first.id, startsAt: new Date(start + d2), endsAt: new Date(start + d2 + d1) },
    ],
  }
}

/* ---------------- Warnings for the admin day view ---------------- */

export type Warning = { kind: 'gap' | 'unavailable' | 'event'; slotId?: string; message: string }

export function scheduleWarnings(input: {
  dayStart: Date
  slots: SlotLite[]
  settings: ChannelSettings
  videos: Map<string, VideoLite>
  events: Map<string, EventLite>
}): Warning[] {
  const { dayStart, settings } = input
  const dayEnd = dayStart.getTime() + DAY
  const slots = [...input.slots].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  const out: Warning[] = []

  for (const s of slots) {
    if (s.endsAt.getTime() <= dayStart.getTime() || s.startsAt.getTime() >= dayEnd) continue
    if (s.kind === 'video' && s.videoId) {
      const v = input.videos.get(s.videoId)
      if (!v) out.push({ kind: 'unavailable', slotId: s.id, message: 'The video no longer exists.' })
      else {
        const p = videoPlayability(v, s.endsAt)
        if (!p.ok) out.push({ kind: 'unavailable', slotId: s.id, message: `${v.title}: ${PLAYABILITY_TEXT[p.reason]}. The fallback will play instead.` })
      }
    } else if (s.kind === 'live_event' && s.liveEventId) {
      const ev = input.events.get(s.liveEventId)
      if (!ev) out.push({ kind: 'event', slotId: s.id, message: 'The live event no longer exists.' })
      else if (ev.status === 'cancelled') out.push({ kind: 'event', slotId: s.id, message: `${ev.title}: this live event is cancelled. The fallback will play instead.` })
    }
  }

  // Gaps inside the on-air hours of this day.
  for (const [a, b] of onAirSegments(settings)) {
    let cursor = dayStart.getTime() + a * MIN
    const end = dayStart.getTime() + b * MIN
    for (const s of slots) {
      const sStart = s.startsAt.getTime()
      const sEnd = s.endsAt.getTime()
      if (sEnd <= cursor) continue
      if (sStart >= end) break
      if (sStart > cursor) out.push(gap(cursor, Math.min(sStart, end), dayEnd))
      cursor = Math.max(cursor, sEnd)
      if (cursor >= end) break
    }
    if (cursor < end) out.push(gap(cursor, end, dayEnd))
  }
  return out
}

function gap(from: number, to: number, dayEnd: number): Warning {
  return { kind: 'gap', message: `Nothing scheduled from ${formatHm(new Date(from))} to ${to === dayEnd ? '24:00' : formatHm(new Date(to))}. The fallback playlist will play.` }
}
