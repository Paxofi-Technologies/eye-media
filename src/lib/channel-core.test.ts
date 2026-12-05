import { describe, expect, it } from 'vitest'
import {
  appendStart,
  closeGapAfterRemoval,
  formatHm,
  isWithinOnAir,
  lagosDateToStart,
  lagosDayStart,
  nextOnAirStart,
  parseHm,
  pickFallback,
  resolveChannel,
  scheduleWarnings,
  swapWithNeighbour,
  videoPlayability,
  type ChannelSettings,
  type EventLite,
  type SlotLite,
  type VideoLite,
} from './channel-core'

const settings: ChannelSettings = { onAirStart: '07:00', onAirEnd: '23:00', startingSoonMinutes: 10, offAirMessage: null }
// Lagos is UTC+1: 07:00 Lagos is 06:00 UTC.
const day = lagosDateToStart('2026-12-10')!
const at = (hm: string, plusSec = 0) => new Date(day.getTime() + parseHm(hm)! * 60_000 + plusSec * 1000)

const video = (id: string, seconds: number, extra: Partial<VideoLite> = {}): VideoLite => ({
  id, title: `Video ${id}`, status: 'approved', mediaStatus: 'ready', provider: 'mux', muxPrivatePlaybackId: `pb-${id}`,
  durationSeconds: seconds, rightsBasis: 'original', rightsValidUntil: null, ...extra,
})
const slot = (id: string, videoId: string, from: string, to: string, pinned = false): SlotLite => ({
  id, kind: 'video', videoId, liveEventId: null, startsAt: at(from), endsAt: at(to), pinned,
})
const liveSlot = (id: string, eventId: string, from: string, to: string): SlotLite => ({
  id, kind: 'live_event', videoId: null, liveEventId: eventId, startsAt: at(from), endsAt: at(to), pinned: true,
})
const map = <T extends { id: string }>(...items: T[]) => new Map(items.map((i) => [i.id, i]))

describe('Lagos time helpers', () => {
  it('parses and formats times', () => {
    expect(parseHm('07:00')).toBe(420)
    expect(parseHm('24:00')).toBe(1440)
    expect(parseHm('25:00')).toBeNull()
    expect(parseHm('7pm')).toBeNull()
    expect(formatHm(at('18:30'))).toBe('18:30')
  })
  it('finds the start of the Lagos day and rejects impossible dates', () => {
    expect(lagosDayStart(at('18:30')).toISOString()).toBe('2026-12-09T23:00:00.000Z')
    expect(lagosDateToStart('2026-02-30')).toBeNull()
    expect(lagosDateToStart('nonsense')).toBeNull()
  })
})

describe('on-air window', () => {
  it('is on air inside the window only', () => {
    expect(isWithinOnAir(settings, at('06:59'))).toBe(false)
    expect(isWithinOnAir(settings, at('07:00'))).toBe(true)
    expect(isWithinOnAir(settings, at('22:59'))).toBe(true)
    expect(isWithinOnAir(settings, at('23:00'))).toBe(false)
  })
  it('supports a window that wraps past midnight and round-the-clock', () => {
    const night = { ...settings, onAirStart: '18:00', onAirEnd: '02:00' }
    expect(isWithinOnAir(night, at('23:30'))).toBe(true)
    expect(isWithinOnAir(night, at('01:00'))).toBe(true)
    expect(isWithinOnAir(night, at('12:00'))).toBe(false)
    expect(isWithinOnAir({ ...settings, onAirStart: '00:00', onAirEnd: '00:00' }, at('03:00'))).toBe(true)
  })
  it('finds the next time the channel goes on air', () => {
    expect(formatHm(nextOnAirStart(settings, at('05:00'))!)).toBe('07:00')
    expect(nextOnAirStart(settings, at('05:00'))!.getTime()).toBe(at('07:00').getTime())
    expect(nextOnAirStart(settings, at('23:30'))!.getTime()).toBe(at('07:00').getTime() + 24 * 3_600_000)
  })
})

describe('video playability', () => {
  const t = at('10:00')
  it('accepts approved or published, ready, cleared videos', () => {
    expect(videoPlayability(video('a', 60), t).ok).toBe(true)
    expect(videoPlayability(video('a', 60, { status: 'published' }), t).ok).toBe(true)
  })
  it('refuses anything else, with a reason', () => {
    const reason = (v: VideoLite) => {
      const r = videoPlayability(v, t)
      return r.ok ? 'ok' : r.reason
    }
    expect(reason(video('a', 60, { status: 'pending' }))).toBe('not_approved')
    expect(reason(video('a', 60, { status: 'unpublished' }))).toBe('not_approved')
    expect(reason(video('a', 60, { mediaStatus: 'processing' }))).toBe('processing')
    expect(reason(video('a', 60, { muxPrivatePlaybackId: null }))).toBe('no_media')
    expect(reason(video('a', 60, { provider: 'youtube' }))).toBe('no_media')
    expect(reason(video('a', 0))).toBe('no_duration')
    expect(reason(video('a', 60, { rightsBasis: null }))).toBe('not_cleared')
    expect(reason(video('a', 60, { rightsValidUntil: new Date(t.getTime() - 1) }))).toBe('rights_expired')
    expect(reason(video('a', 60, { rightsValidUntil: new Date(t.getTime() + 1000) }))).toBe('ok')
  })
})

describe('resolveChannel', () => {
  const videos = map(video('a', 1800), video('b', 1800), video('f1', 600), video('f2', 300))
  const base = { settings, fallbackVideoIds: ['f1', 'f2'], videos, events: new Map<string, EventLite>() }

  it('plays the scheduled video from the right offset, and says what is next', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30'), slot('s2', 'b', '08:30', '09:00')]
    const r = resolveChannel({ ...base, slots, now: at('08:10', 5) })
    expect(r).toMatchObject({ state: 'program', videoId: 'a', offsetSeconds: 605 })
    if (r.state === 'program') {
      expect(r.next?.videoId).toBe('b')
      expect(r.validUntil.getTime()).toBe(at('08:30').getTime())
    }
  })

  it('starts the next programme the second the previous one ends', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30'), slot('s2', 'b', '08:30', '09:00')]
    expect(resolveChannel({ ...base, slots, now: at('08:29', 59) })).toMatchObject({ videoId: 'a' })
    expect(resolveChannel({ ...base, slots, now: at('08:30') })).toMatchObject({ videoId: 'b', offsetSeconds: 0 })
  })

  it('two viewers at the same moment get the same answer', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30')]
    const now = at('08:12', 33)
    expect(resolveChannel({ ...base, slots, now })).toEqual(resolveChannel({ ...base, slots, now: new Date(now.getTime()) }))
  })

  it('plays the fallback for a gap inside on-air hours and shows off air outside them', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30')]
    const gapNow = resolveChannel({ ...base, slots, now: at('12:00') })
    expect(gapNow).toMatchObject({ state: 'fallback', reason: 'gap' })
    expect(resolveChannel({ ...base, slots, now: at('03:00') })).toMatchObject({ state: 'off_air' })
    expect(resolveChannel({ ...base, slots, now: at('23:30') })).toMatchObject({ state: 'off_air' })
  })

  it('still plays a scheduled item outside the normal hours', () => {
    const slots = [slot('s1', 'a', '23:30', '23:59')]
    expect(resolveChannel({ ...base, slots, now: at('23:40') })).toMatchObject({ state: 'program' })
  })

  it('falls back when the scheduled video cannot play, instead of a blank screen', () => {
    const v = map(video('a', 1800, { status: 'unpublished' }), video('f1', 600))
    const r = resolveChannel({ ...base, videos: v, slots: [slot('s1', 'a', '08:00', '08:30')], now: at('08:05') })
    expect(r).toMatchObject({ state: 'fallback', reason: 'unavailable', videoId: 'f1' })
  })

  it('handles an empty fallback playlist', () => {
    const r = resolveChannel({ ...base, fallbackVideoIds: [], slots: [], now: at('12:00') })
    expect(r).toMatchObject({ state: 'fallback', videoId: null })
  })

  describe('live events', () => {
    const slots = [slot('s1', 'a', '17:30', '18:00'), liveSlot('s2', 'ev1', '18:00', '19:00'), slot('s3', 'b', '19:00', '19:30')]
    const ev = (status: EventLite['status']) => new Map<string, EventLite>([['ev1', { id: 'ev1', title: 'Election', status }]])

    it('takes over when the event is live', () => {
      expect(resolveChannel({ ...base, slots, events: ev('live'), now: at('18:20') })).toMatchObject({ state: 'live', liveEventId: 'ev1' })
    })
    it('shows Starting soon, then the fallback, if the encoder is late', () => {
      expect(resolveChannel({ ...base, slots, events: ev('scheduled'), now: at('18:03') })).toMatchObject({ state: 'starting_soon' })
      expect(resolveChannel({ ...base, slots, events: ev('scheduled'), now: at('18:15') })).toMatchObject({ state: 'fallback', reason: 'event_not_live' })
    })
    it('goes back to the schedule when the event ends', () => {
      expect(resolveChannel({ ...base, slots, events: ev('ended'), now: at('18:30') })).toMatchObject({ state: 'fallback', reason: 'event_not_live' })
      expect(resolveChannel({ ...base, slots, events: ev('ended'), now: at('19:10') })).toMatchObject({ state: 'program', videoId: 'b' })
    })
    it('lets a live event that runs over its slot keep the channel until it ends', () => {
      const lonely = [liveSlot('s2', 'ev1', '18:00', '19:00')]
      expect(resolveChannel({ ...base, slots: lonely, events: ev('live'), now: at('19:20') })).toMatchObject({ state: 'live', endsAt: null })
      expect(resolveChannel({ ...base, slots: lonely, events: ev('ended'), now: at('19:20') })).toMatchObject({ state: 'fallback' })
    })
  })
})

describe('pickFallback', () => {
  const videos = map(video('f1', 100), video('f2', 50))
  it('loops by the clock so every viewer sees the same item', () => {
    const input = { fallbackVideoIds: ['f1', 'f2'], videos }
    const a = pickFallback(input, new Date(0))!
    expect(a).toMatchObject({ videoId: 'f1', offsetSeconds: 0 })
    expect(pickFallback(input, new Date(120_000))!).toMatchObject({ videoId: 'f2', offsetSeconds: 20 })
    expect(pickFallback(input, new Date(150_000))!).toMatchObject({ videoId: 'f1', offsetSeconds: 0 })
  })
  it('skips items that cannot play', () => {
    const v = map(video('f1', 100, { status: 'rejected' }), video('f2', 50))
    expect(pickFallback({ fallbackVideoIds: ['f1', 'f2'], videos: v }, new Date(10_000))!.videoId).toBe('f2')
  })
})

describe('editing the schedule', () => {
  it('appends after the last item of the day, or at the on-air start', () => {
    expect(formatHm(appendStart([], day, settings))).toBe('07:00')
    expect(formatHm(appendStart([slot('s1', 'a', '08:00', '08:30')], day, settings))).toBe('08:30')
  })
  it('closes the gap after removing an item, only through the chained items', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30'), slot('s2', 'b', '08:30', '09:00'), slot('s3', 'a', '09:00', '09:30'), slot('s4', 'b', '10:00', '10:30')]
    const ups = closeGapAfterRemoval(slots, 's1')
    expect(ups.map((u) => u.id)).toEqual(['s2', 's3'])
    expect(formatHm(ups[0]!.startsAt)).toBe('08:00')
    expect(formatHm(ups[1]!.endsAt)).toBe('09:00')
  })
  it('does not move pinned items when closing a gap', () => {
    const slots = [slot('s1', 'a', '08:00', '08:30'), slot('s2', 'b', '08:30', '09:00', true)]
    expect(closeGapAfterRemoval(slots, 's1')).toEqual([])
  })
  it('swaps two chained items and keeps the block contiguous', () => {
    const slots = [slot('s1', 'a', '08:00', '08:20'), slot('s2', 'b', '08:20', '09:00')]
    const r = swapWithNeighbour(slots, 's2', 'up')
    expect(r.ok).toBe(true)
    if (r.ok) {
      const s2 = r.updates.find((u) => u.id === 's2')!
      const s1 = r.updates.find((u) => u.id === 's1')!
      expect([formatHm(s2.startsAt), formatHm(s2.endsAt)]).toEqual(['08:00', '08:40'])
      expect([formatHm(s1.startsAt), formatHm(s1.endsAt)]).toEqual(['08:40', '09:00'])
    }
  })
  it('refuses to move pinned items, items with a gap between them, or past the ends', () => {
    expect(swapWithNeighbour([slot('s1', 'a', '08:00', '08:20', true), slot('s2', 'b', '08:20', '09:00')], 's2', 'up').ok).toBe(false)
    expect(swapWithNeighbour([slot('s1', 'a', '08:00', '08:20'), slot('s2', 'b', '08:30', '09:00')], 's2', 'up').ok).toBe(false)
    expect(swapWithNeighbour([slot('s1', 'a', '08:00', '08:20')], 's1', 'up').ok).toBe(false)
  })
})

describe('scheduleWarnings', () => {
  const videos = map(video('a', 1800), video('x', 1800, { rightsBasis: null }))
  it('reports gaps inside on-air hours', () => {
    const w = scheduleWarnings({ dayStart: day, slots: [slot('s1', 'a', '08:00', '08:30')], settings, videos, events: new Map() })
    const gaps = w.filter((x) => x.kind === 'gap').map((x) => x.message)
    expect(gaps).toHaveLength(2)
    expect(gaps[0]).toContain('07:00 to 08:00')
    expect(gaps[1]).toContain('08:30 to 23:00')
  })
  it('reports no gap when the day is fully covered', () => {
    const w = scheduleWarnings({ dayStart: day, slots: [slot('s1', 'a', '07:00', '23:00')], settings, videos, events: new Map() })
    expect(w).toEqual([])
  })
  it('reports items that cannot air', () => {
    const w = scheduleWarnings({ dayStart: day, slots: [slot('s1', 'x', '07:00', '23:00')], settings, videos, events: new Map() })
    expect(w.find((x) => x.kind === 'unavailable')?.message).toContain('No broadcast clearance')
  })
  it('reports a cancelled live event', () => {
    const w = scheduleWarnings({ dayStart: day, slots: [liveSlot('s1', 'ev', '07:00', '23:00')], settings, videos, events: map<EventLite>({ id: 'ev', title: 'T', status: 'cancelled' }) })
    expect(w.find((x) => x.kind === 'event')).toBeTruthy()
  })
})
