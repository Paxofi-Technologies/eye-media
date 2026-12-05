import { describe, expect, it } from 'vitest'
import {
  buildPublicNow,
  clockSkewMs,
  guideEntries,
  mergeGuide,
  nowMarkerIndex,
  positionSeconds,
  tokenTtlSeconds,
  type GuideEntry,
  type PayloadDeps,
} from './channel-payload'
import type { ChannelNow, EventLite, VideoLite } from './channel-core'

const T = new Date('2026-12-10T10:00:00Z')
const vid = (id: string, over: Partial<VideoLite> = {}): VideoLite => ({
  id, title: `Title ${id}`, status: 'approved', mediaStatus: 'ready', provider: 'mux', muxPrivatePlaybackId: `priv${id}AAAAAAAA`,
  durationSeconds: 600, rightsBasis: 'original', rightsValidUntil: null, ...over,
})
const deps = (over: Partial<PayloadDeps> = {}): PayloadDeps => ({
  now: T,
  videos: new Map([['a', vid('a')], ['b', vid('b')]]),
  events: new Map<string, EventLite>([['e1', { id: 'e1', title: 'Council live', status: 'live' }]]),
  signVideo: (id, ttl) => `tok:${id}:${ttl}`,
  livePlaybackId: (id) => (id === 'e1' ? 'pubE1AAAAAAAA' : null),
  ...over,
})
const next = { startsAt: new Date(T.getTime() + 600_000), kind: 'video' as const, videoId: 'b', liveEventId: null }

describe('buildPublicNow', () => {
  it('program: position base is the slot start, token outlives the slot', () => {
    const n: ChannelNow = { state: 'program', slotId: 's1', videoId: 'a', offsetSeconds: 120, startsAt: new Date(T.getTime() - 120_000), endsAt: new Date(T.getTime() + 480_000), next, validUntil: new Date(T.getTime() + 480_000) }
    const p = buildPublicNow(n, deps())
    expect(p).toMatchObject({ state: 'program', key: 'slot:s1', title: 'Title a', startedAt: T.getTime() - 120_000, next: { title: 'Title b', kind: 'video' } })
    expect(p.playback).toMatchObject({ kind: 'mux', live: false })
    // 480s left + 10 min margin
    expect((p.playback as { token: string }).token).toBe('tok:privaAAAAAAAA:1080')
    expect(positionSeconds(p.startedAt, T.getTime())).toBe(120)
  })

  it('never exposes a private id without a token, and degrades when signing is off', () => {
    const n: ChannelNow = { state: 'program', slotId: 's1', videoId: 'a', offsetSeconds: 0, startsAt: T, endsAt: new Date(T.getTime() + 600_000), next: null, validUntil: T }
    expect(buildPublicNow(n, deps({ signVideo: () => null })).playback).toEqual({ kind: 'none', reason: 'missing' })
  })

  it('live: public playback id, no token, no start offset', () => {
    const n: ChannelNow = { state: 'live', liveEventId: 'e1', slotId: 's2', endsAt: null, next: null, validUntil: new Date(T.getTime() + 20_000) }
    const p = buildPublicNow(n, deps())
    expect(p).toMatchObject({ state: 'live', title: 'Council live', startedAt: null, liveEventId: 'e1', playback: { kind: 'mux', token: null, live: true } })
  })

  it('live with no public id falls back to no playback', () => {
    const n: ChannelNow = { state: 'live', liveEventId: 'zz', slotId: null, endsAt: null, next: null, validUntil: T }
    expect(buildPublicNow(n, deps()).playback).toEqual({ kind: 'none', reason: 'missing' })
  })

  it('starting soon and off air carry no playback', () => {
    const soon: ChannelNow = { state: 'starting_soon', liveEventId: 'e1', startsAt: T, next: null, validUntil: T }
    expect(buildPublicNow(soon, deps())).toMatchObject({ state: 'starting_soon', playback: null, startingSoonAt: T.getTime(), title: 'Council live' })
    const off: ChannelNow = { state: 'off_air', nextOnAirAt: new Date(T.getTime() + 3_600_000), message: 'Back at 7', next: null, validUntil: T }
    expect(buildPublicNow(off, deps())).toMatchObject({ state: 'off_air', playback: null, offAir: { message: 'Back at 7' } })
  })

  it('fallback: start derived from the end so every viewer agrees; reason kept', () => {
    const end = new Date(T.getTime() + 200_000)
    const n: ChannelNow = { state: 'fallback', reason: 'gap', videoId: 'b', offsetSeconds: 400, endsAt: end, next: null, validUntil: end }
    const p = buildPublicNow(n, deps())
    expect(p.fallbackReason).toBe('gap')
    expect(positionSeconds(p.startedAt, T.getTime())).toBe(400)
  })

  it('fallback with an empty playlist has no playback', () => {
    const n: ChannelNow = { state: 'fallback', reason: 'gap', videoId: null, offsetSeconds: 0, endsAt: null, next: null, validUntil: T }
    expect(buildPublicNow(n, deps())).toMatchObject({ playback: null, key: 'fb:none' })
  })

  it('serialises to JSON with no Dates', () => {
    const n: ChannelNow = { state: 'off_air', nextOnAirAt: T, message: null, next, validUntil: T }
    expect(JSON.parse(JSON.stringify(buildPublicNow(n, deps())))).toMatchObject({ validUntil: T.getTime() })
  })
})

describe('timing helpers', () => {
  it('token lives at least 15 minutes, otherwise remaining plus margin', () => {
    expect(tokenTtlSeconds(T, new Date(T.getTime() + 60_000))).toBe(15 * 60)
    expect(tokenTtlSeconds(T, new Date(T.getTime() + 3_600_000))).toBe(3600 + 600)
    expect(tokenTtlSeconds(T, null)).toBe(15 * 60)
  })
  it('clock skew corrects a device that is behind or ahead', () => {
    expect(clockSkewMs(10_000, 4_000)).toBe(6_000)
    expect(clockSkewMs(10_000, 14_000)).toBe(-4_000)
    expect(clockSkewMs(10_000, 10_000, 600)).toBe(300)
  })
  it('position never goes negative', () => {
    expect(positionSeconds(5_000, 1_000)).toBe(0)
    expect(positionSeconds(null, 1_000)).toBe(0)
  })
})

describe('guideEntries', () => {
  const s = (id: string, kind: 'video' | 'live_event', ref: string, h: number) => ({
    id,
    kind,
    videoId: kind === 'video' ? ref : null,
    liveEventId: kind === 'live_event' ? ref : null,
    startsAt: new Date(T.getTime() + h * 3_600_000),
    endsAt: new Date(T.getTime() + (h + 1) * 3_600_000),
  })
  const videos = new Map([['a', vid('a')], ['x', vid('x', { rightsBasis: null })]])
  const events = new Map<string, EventLite>([
    ['e1', { id: 'e1', title: 'Council', status: 'scheduled' }],
    ['e2', { id: 'e2', title: 'Gone', status: 'cancelled' }],
  ])
  const ok = (v: VideoLite) => Boolean(v.rightsBasis)

  it('sorts, keeps titles of playable items and hides the rest', () => {
    const g = guideEntries([s('3', 'live_event', 'e2', 3), s('1', 'video', 'x', 1), s('0', 'video', 'a', 0), s('2', 'live_event', 'e1', 2), s('4', 'video', 'missing', 4)], videos, events, ok)
    expect(g.map((e) => [e.id, e.title, e.replaced])).toEqual([
      ['0', 'Title a', false],
      ['1', 'Eye TV selection', true],
      ['2', 'Council', false],
      ['3', 'Eye TV selection', true],
      ['4', 'Eye TV selection', true],
    ])
    expect(g[2]).toMatchObject({ kind: 'live_event', liveEventId: 'e1', eventStatus: 'scheduled' })
  })
})

describe('mergeGuide', () => {
  const H = 3_600_000
  const prog = (id: string, h: number, over: Partial<GuideEntry> = {}): GuideEntry => ({
    id, kind: 'video', title: id, startsAt: T.getTime() + h * H, endsAt: T.getTime() + (h + 1) * H, replaced: false, liveEventId: null, eventStatus: null, ...over,
  })
  const onAirEvent = prog('slot-ev', 2, { kind: 'live_event', liveEventId: 'ev1', eventStatus: 'scheduled', title: 'Assembly' })
  const otherCityEvent = prog('slot-ev2', 4, { kind: 'live_event', liveEventId: 'ev2', eventStatus: 'scheduled', title: 'Abuja feed' })

  it('merges by time and shows a channel live event once, as the event row', () => {
    const items = mergeGuide([prog('p0', 0), onAirEvent, prog('p3', 3)], [{ id: 'ev1', startsAt: new Date(T.getTime() + 2 * H) }, { id: 'ev9', startsAt: new Date(T.getTime() + H) }], null)
    expect(items.map((i) => (i.type === 'event' ? `ev:${i.eventId}:${i.onChannel}` : `p:${i.entry.id}`))).toEqual(['p:p0', 'ev:ev9:false', 'ev:ev1:true', 'p:p3'])
  })

  it('with a city: only that city\'s live events', () => {
    const items = mergeGuide([prog('p0', 0), onAirEvent, otherCityEvent], [{ id: 'ev1', startsAt: new Date(T.getTime() + 2 * H) }], 'Lagos')
    expect(items.map((i) => (i.type === 'event' ? i.eventId : i.entry.id))).toEqual(['ev1'])
  })

  it('keeps a channel live event whose event row is not in the day list (e.g. it started the day before)', () => {
    const items = mergeGuide([otherCityEvent], [], null)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ type: 'programme' })
  })

  it('places the now marker', () => {
    const items = [{ at: 1 }, { at: 5 }, { at: 9 }]
    expect(nowMarkerIndex(items, 6, true)).toBe(2)
    expect(nowMarkerIndex(items, 0, true)).toBe(0)
    expect(nowMarkerIndex(items, 10, true)).toBe(3)
    expect(nowMarkerIndex(items, 6, false)).toBeNull()
  })
})
