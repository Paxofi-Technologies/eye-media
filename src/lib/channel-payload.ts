/**
 * The public "what is on now" answer for the channel player (FR-14.6, FR-14.14). Pure: the server wrapper in
 * channel-public.ts loads the data and signs the tokens. The answer is the same for every viewer, so it can be
 * cached; the player works out its own position from `startedAt` and the clock, never from a per-request offset.
 */
import type { ChannelNow, EventLite, NextInfo, VideoLite } from './channel-core'

export type PublicPlayback =
  | { kind: 'mux'; playbackId: string; token: string | null; live: boolean }
  | { kind: 'none'; reason: 'missing' }

export type PublicNext = { kind: 'video' | 'live_event'; title: string; startsAt: number }

export type PublicNow = {
  /** Server clock when this was built (ms). The client uses it to correct for a wrong device clock. */
  serverTime: number
  /** Ask again at or after this instant (ms). */
  validUntil: number
  state: 'program' | 'live' | 'starting_soon' | 'fallback' | 'off_air'
  /** Stable id of what is playing (slot, live event or fallback video) so the client can tell when it changed. */
  key: string
  title: string | null
  /** The episode, when `title` is the name of its programme. */
  episode: string | null
  /** When the current item began (ms); the viewer's position is serverNow - startedAt. */
  startedAt: number | null
  /** When it ends (ms), null if unknown (live, or no fallback). */
  endsAt: number | null
  playback: PublicPlayback | null
  next: PublicNext | null
  startingSoonAt: number | null
  offAir: { nextOnAirAt: number | null; message: string | null } | null
  fallbackReason: 'gap' | 'unavailable' | 'event_not_live' | null
  /** The live event behind a live or starting-soon state, so the page can link to its own broadcast page. */
  liveEventId: string | null
}

export type PayloadDeps = {
  now: Date
  videos: Map<string, VideoLite>
  events: Map<string, EventLite>
  /** Signs a viewing token for a private Mux playback id; returns null when signing is not configured. */
  signVideo: (privatePlaybackId: string, ttlSeconds: number) => string | null
  /** Public playback id of a live event that is on air (null if it has none). */
  livePlaybackId: (eventId: string) => string | null
  /** The programme a scheduled video is an episode of, as the timetable names it (null = none). */
  programmeTitle?: (video: VideoLite, startsAt: Date) => string | null
}

/** A token must outlive the item it is for, with room for a late client; but never be reusable for long. */
export const TOKEN_MARGIN_SECONDS = 10 * 60
export const MIN_TOKEN_SECONDS = 15 * 60

export function tokenTtlSeconds(now: Date, endsAt: Date | null): number {
  const remaining = endsAt ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 1000)) : 0
  return Math.max(MIN_TOKEN_SECONDS, remaining + TOKEN_MARGIN_SECONDS)
}

function nextOf(n: NextInfo | null, deps: PayloadDeps): PublicNext | null {
  if (!n) return null
  const v = n.kind === 'video' ? deps.videos.get(n.videoId ?? '') : undefined
  const title = n.kind === 'video' ? ((v && deps.programmeTitle?.(v, n.startsAt)) ?? v?.title) : deps.events.get(n.liveEventId ?? '')?.title
  return { kind: n.kind, title: title ?? (n.kind === 'video' ? 'Programme' : 'Live event'), startsAt: n.startsAt.getTime() }
}

function videoPlayback(videoId: string, endsAt: Date | null, deps: PayloadDeps): PublicPlayback {
  const v = deps.videos.get(videoId)
  if (!v?.muxPrivatePlaybackId) return { kind: 'none', reason: 'missing' }
  const token = deps.signVideo(v.muxPrivatePlaybackId, tokenTtlSeconds(deps.now, endsAt))
  return token ? { kind: 'mux', playbackId: v.muxPrivatePlaybackId, token, live: false } : { kind: 'none', reason: 'missing' }
}

export function buildPublicNow(n: ChannelNow, deps: PayloadDeps): PublicNow {
  const t = deps.now.getTime()
  const base = {
    serverTime: t,
    validUntil: n.validUntil.getTime(),
    next: nextOf(n.next, deps),
    startingSoonAt: null as number | null,
    offAir: null as PublicNow['offAir'],
    fallbackReason: null as PublicNow['fallbackReason'],
    liveEventId: null as string | null,
    episode: null as string | null,
  }

  switch (n.state) {
    case 'program': {
      const v = deps.videos.get(n.videoId)
      const programme = v ? (deps.programmeTitle?.(v, n.startsAt) ?? null) : null
      return { ...base, state: 'program', key: `slot:${n.slotId}`, title: programme ?? v?.title ?? null, episode: programme ? v!.title : null, startedAt: n.startsAt.getTime(), endsAt: n.endsAt.getTime(), playback: videoPlayback(n.videoId, n.endsAt, deps) }
    }
    case 'live': {
      const ev = deps.events.get(n.liveEventId)
      const id = deps.livePlaybackId(n.liveEventId)
      return {
        ...base,
        state: 'live',
        key: `live:${n.liveEventId}`,
        liveEventId: n.liveEventId,
        title: ev?.title ?? null,
        startedAt: null,
        endsAt: n.endsAt?.getTime() ?? null,
        playback: id ? { kind: 'mux', playbackId: id, token: null, live: true } : { kind: 'none', reason: 'missing' },
      }
    }
    case 'starting_soon': {
      const ev = deps.events.get(n.liveEventId)
      return { ...base, state: 'starting_soon', key: `soon:${n.liveEventId}`, liveEventId: n.liveEventId, title: ev?.title ?? null, startedAt: null, endsAt: null, playback: null, startingSoonAt: n.startsAt.getTime() }
    }
    case 'fallback': {
      const v = n.videoId ? deps.videos.get(n.videoId) : null
      return {
        ...base,
        state: 'fallback',
        key: n.videoId ? `fb:${n.videoId}:${n.endsAt?.getTime() ?? 0}` : 'fb:none',
        title: v?.title ?? null,
        startedAt: n.videoId && n.endsAt ? n.endsAt.getTime() - (v?.durationSeconds ?? 0) * 1000 : null,
        endsAt: n.endsAt?.getTime() ?? null,
        playback: n.videoId ? videoPlayback(n.videoId, n.endsAt, deps) : null,
        fallbackReason: n.reason,
      }
    }
    case 'off_air':
      return { ...base, state: 'off_air', key: 'off', title: null, startedAt: null, endsAt: null, playback: null, offAir: { nextOnAirAt: n.nextOnAirAt?.getTime() ?? null, message: n.message } }
  }
}

/** Seconds into the current item a viewer should be at, given the server-corrected clock. */
export function positionSeconds(startedAt: number | null, correctedNowMs: number): number {
  return startedAt == null ? 0 : Math.max(0, (correctedNowMs - startedAt) / 1000)
}

/** Clock correction: server time minus the device time at the moment the answer arrived. */
export function clockSkewMs(serverTime: number, deviceNowAtReceive: number, roundTripMs = 0): number {
  return serverTime + roundTripMs / 2 - deviceNowAtReceive
}

/* ---------------- Day guide (Watch page and TV guide) ---------------- */

export type GuideEntry = {
  id: string
  kind: 'video' | 'live_event'
  title: string
  startsAt: number
  endsAt: number
  /** A scheduled programme that cannot air (not cleared, expired, removed) is shown as the station selection. */
  replaced: boolean
  liveEventId: string | null
  eventStatus: EventLite['status'] | null
}

/** What the public may see of a day's schedule. Titles of items that cannot air are not shown. */
export function guideEntries(
  slots: { id: string; kind: 'video' | 'live_event'; videoId: string | null; liveEventId: string | null; startsAt: Date; endsAt: Date }[],
  videos: Map<string, VideoLite>,
  events: Map<string, EventLite>,
  isPlayable: (v: VideoLite, at: Date) => boolean,
): GuideEntry[] {
  return [...slots]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .flatMap((s): GuideEntry[] => {
      const base = { id: s.id, startsAt: s.startsAt.getTime(), endsAt: s.endsAt.getTime() }
      if (s.kind === 'video') {
        const v = s.videoId ? videos.get(s.videoId) : undefined
        const ok = Boolean(v && isPlayable(v, s.endsAt))
        return [{ ...base, kind: 'video', title: ok ? v!.title : 'Eye TV selection', replaced: !ok, liveEventId: null, eventStatus: null }]
      }
      const ev = s.liveEventId ? events.get(s.liveEventId) : undefined
      if (!ev || ev.status === 'cancelled') {
        return [{ ...base, kind: 'video', title: 'Eye TV selection', replaced: true, liveEventId: null, eventStatus: null }]
      }
      return [{ ...base, kind: 'live_event', title: ev.title, replaced: false, liveEventId: ev.id, eventStatus: ev.status }]
    })
}

/* ---------------- TV guide: channel programmes and live events together ---------------- */

export type GuideItem<E extends GuideEntry = GuideEntry> =
  | { type: 'programme'; at: number; entry: E }
  /** A live event (rich row). `onChannel`: it is also scheduled on the Eye TV channel. */
  | { type: 'event'; at: number; eventId: string; onChannel: boolean }

/**
 * One day of the TV guide (FR-14.9). `events` are the day's live events after the city filter. With a city
 * chosen, only that city's live events are listed (the filter is for live events; channel programmes have no city).
 */
export function mergeGuide<E extends GuideEntry>(entries: E[], events: { id: string; startsAt: Date }[], city: string | null): GuideItem<E>[] {
  const eventIds = new Set(events.map((e) => e.id))
  const onChannel = new Set(entries.filter((e) => e.liveEventId).map((e) => e.liveEventId!))
  const items: GuideItem<E>[] = []
  for (const e of entries) {
    if (e.kind === 'live_event' && e.liveEventId && eventIds.has(e.liveEventId)) continue // shown as the event row below
    if (city) continue
    items.push({ type: 'programme', at: e.startsAt, entry: e })
  }
  for (const ev of events) items.push({ type: 'event', at: ev.startsAt.getTime(), eventId: ev.id, onChannel: onChannel.has(ev.id) })
  return items.sort((a, b) => a.at - b.at)
}

/** Where the "now" line goes: before the first item that starts after `now` (null when the day is not today). */
export function nowMarkerIndex(items: { at: number }[], now: number, isToday: boolean): number | null {
  if (!isToday) return null
  const i = items.findIndex((x) => x.at > now)
  return i < 0 ? items.length : i
}
