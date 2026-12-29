import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { SlotLite, VideoLite } from './channel-core'
import { guideEntries } from './channel-payload'
import { airTimes, blockState, blockTimes, broadcastDayStart, dayBlocks, planDay, programmeTitle, timesText, timetableGuide, type Episode, type Programme, type TimetableBlock } from './timetable'

const prog = (id: string, over: Partial<Programme> = {}): Programme => ({ id, slug: id, name: id.toUpperCase(), description: '', colour: '#000000', isNews: false, active: true, position: 0, ...over })
const programmes = new Map([prog('wd'), prog('biz'), prog('news', { isNews: true })].map((p) => [p.id, p]))
const block = (id: string, hm: string, programmeId: string | null, mode: TimetableBlock['mode'] = 'episode', name: string | null = null): TimetableBlock => ({ id, startMinute: Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)), programmeId, name, mode })
const table = [
  block('night', '00:00', null, 'replay', 'Repeats'),
  block('a', '06:00', 'wd'),
  block('n', '07:00', 'news', 'episode', 'Morning News'),
  block('b', '07:20', 'biz'),
  block('r', '19:20', 'wd', 'repeat'),
  block('f', '20:20', null, 'filler', 'Continuity'),
]
const day = new Date('2027-01-05T05:00:00Z') // 06:00 in Lagos
const at = (h: number, m = 0) => new Date(day.getTime() + ((h * 60 + m) - 360) * 60_000)
const blocks = dayBlocks(table, programmes, day)
const ep = (id: string, programmeId: string, minutes: number, over: Partial<Episode> = {}): Episode => ({
  id, title: `T ${id}`, programmeId, status: 'published', mediaStatus: 'ready', provider: 'mux', muxPrivatePlaybackId: 'x', durationSeconds: minutes * 60, rightsBasis: 'original', rightsValidUntil: null,
  createdAt: new Date('2027-01-01T00:00:00Z'), lastScheduled: null, ...over,
})
const slot = (id: string, videoId: string, startsAt: Date, minutes: number): SlotLite => ({ id, kind: 'video', videoId, liveEventId: null, startsAt, endsAt: new Date(startsAt.getTime() + minutes * 60_000), pinned: true })
const early = new Date(day.getTime() - 3_600_000)

describe('the broadcast day', () => {
  it('starts at 06:00 Lagos time', () => {
    expect(broadcastDayStart(new Date('2027-01-05T05:00:00Z'))).toEqual(day)
    expect(broadcastDayStart(new Date('2027-01-06T04:59:59Z'))).toEqual(day)
    expect(broadcastDayStart(new Date('2027-01-06T05:00:00Z')).getTime()).toBe(day.getTime() + 86_400_000)
  })

  it('has no gaps or overlaps and covers 24 hours', () => {
    expect(blocks.map((b) => b.id)).toEqual(['a', 'n', 'b', 'r', 'f', 'night'])
    blocks.slice(1).forEach((b, i) => expect(b.startsAt).toEqual(blocks[i]!.endsAt))
    expect(blocks.at(-1)!.endsAt.getTime() - blocks[0]!.startsAt.getTime()).toBe(86_400_000)
    expect(blockTimes(blocks[2]!)).toBe('07:20–19:20')
  })
})

describe('the timetable the owner approved', () => {
  const sql = readFileSync('drizzle/0016_programmes.sql', 'utf8')
  const seeded = [...sql.matchAll(/'00000000-0000-4000-8000-0000000d28..'(?: AS `id`)?, (\d+)(?: AS `start_minute`)?, (NULL|'[^']+')(?: AS `programme_id`)?, (NULL|'[^']+')(?: AS `name`)?, '(\w+)'/g)]
  it('is seeded as 27 slots with news at the six agreed times', () => {
    const rows = seeded.map((m, i) => ({ id: String(i), startMinute: Number(m[1]), programmeId: m[2] === 'NULL' ? null : m[2]!, name: m[3] === 'NULL' ? null : m[3]!.slice(1, -1), mode: m[4] as TimetableBlock['mode'] }))
    const laid = dayBlocks(rows, new Map(), day)
    expect(laid).toHaveLength(27)
    expect(laid.filter((b) => /News/.test(b.name)).map(blockTimes)).toEqual(['07:00–07:20', '10:00–10:15', '12:00–12:20', '15:00–15:15', '18:00–18:20', '21:00–21:30'])
    expect(blockTimes(laid.at(-1)!)).toBe('00:00–06:00')
  })
})

describe('programmeTitle', () => {
  const v = (programmeId: string | null) => ({ programmeId })
  it('uses the timetable name when the programme matches, else the programme name', () => {
    expect(programmeTitle(v('news'), at(7), table, programmes)).toBe('Morning News')
    expect(programmeTitle(v('news'), at(9), table, programmes)).toBe('NEWS')
    expect(programmeTitle(v('wd'), at(26), table, programmes)).toBe('WD')
    expect(programmeTitle(v(null), at(7), table, programmes)).toBeNull()
  })
})

describe('planDay', () => {
  const plan = (episodes: Episode[], slots: SlotLite[] = [], now = early) => planDay({ blocks, slots, episodes, now })
  const of = (p: ReturnType<typeof plan>, id: string) => p.filter((x) => x.blockId === id).map((x) => x.videoId)

  it('takes the newest episode that has not aired, and repeats it in the evening', () => {
    const p = plan([ep('old', 'wd', 55), ep('new', 'wd', 55, { createdAt: new Date('2027-01-03T00:00:00Z') }), ep('aired', 'wd', 55, { createdAt: new Date('2027-01-04T00:00:00Z'), lastScheduled: new Date('2027-01-04T06:00:00Z') })])
    expect(of(p, 'a')).toEqual(['new'])
    expect(of(p, 'r')).toEqual(['new'])
    expect(p[0]).toMatchObject({ startsAt: at(6), endsAt: at(6, 55), pinned: true })
  })

  it('repeats the one that aired longest ago when nothing is new', () => {
    const p = plan([ep('x', 'wd', 50, { lastScheduled: new Date('2027-01-04T06:00:00Z') }), ep('y', 'wd', 50, { lastScheduled: new Date('2027-01-02T06:00:00Z') })])
    expect(of(p, 'a')).toEqual(['y'])
  })

  it('never chooses news, too-long, uncleared or expiring videos', () => {
    expect(plan([ep('n1', 'news', 15)])).toEqual([])
    expect(of(plan([ep('long', 'wd', 61)]), 'a')).toEqual([])
    expect(of(plan([ep('unclear', 'wd', 30, { rightsBasis: null })]), 'a')).toEqual([])
    expect(of(plan([ep('expires', 'wd', 30, { rightsValidUntil: at(6, 30) })]), 'a')).toEqual([])
  })

  it('trims a file that is a few seconds over', () => {
    const p = plan([ep('t', 'wd', 0, { durationSeconds: 3612 })])
    expect(p[0]!.endsAt).toEqual(at(7))
  })

  it('leaves used, started and past slots alone', () => {
    const eps = [ep('v', 'wd', 50), ep('w', 'wd', 50)]
    expect(of(plan(eps, [slot('s', 'v', at(6), 50)]), 'a')).toEqual([])
    expect(of(plan(eps, [], at(6, 1)), 'a')).toEqual([])
    const live: SlotLite = { ...slot('l', '', at(19, 50), 60), kind: 'live_event', videoId: null, liveEventId: 'e' }
    expect(of(plan(eps, [live]), 'r')).toEqual([])
  })

  it('replays the day overnight without news, inside the slot and without overlaps', () => {
    const p = plan([ep('w', 'wd', 55), ep('z', 'biz', 100), ep('n1', 'news', 15)], [slot('s', 'n1', at(7), 15)]).filter((x) => x.blockId === 'night')
    expect(p.slice(0, 3).map((x) => x.videoId)).toEqual(['w', 'z', 'w'])
    expect(p.some((x) => x.videoId === 'n1')).toBe(false)
    p.slice(1).forEach((x, i) => expect(x.startsAt).toEqual(p[i]!.endsAt))
    expect(p.at(-1)!.endsAt.getTime()).toBeLessThanOrEqual(at(30).getTime())
  })
})

describe('timetableGuide', () => {
  const guide = (slots: SlotLite[], videos: VideoLite[], now = early, events = new Map()) => {
    const vm = new Map(videos.map((v) => [v.id, v]))
    return timetableGuide({ blocks, slots, videos: vm, programmes, now, entries: guideEntries(slots, vm, events, (v) => v.status === 'published') })
  }

  it('shows the whole day before any video is chosen', () => {
    expect(guide([], []).map((e) => e.title)).toEqual(['WD', 'Morning News', 'BIZ', 'WD', 'Continuity', 'Repeats'])
  })

  it('names the episode, but not one that may not air', () => {
    expect(guide([slot('s', 'v', at(6), 50)], [ep('v', 'wd', 50)])[0]).toMatchObject({ title: 'WD', episode: 'T v', endsAt: at(7).getTime() })
    expect(guide([slot('s', 'v', at(6), 50)], [ep('v', 'wd', 50, { status: 'draft' })])[0]).toMatchObject({ title: 'WD', episode: null })
  })

  it('gives a live event its own row and shortens the programme around it', () => {
    const live: SlotLite = { ...slot('l', '', at(19, 50), 60), kind: 'live_event', videoId: null, liveEventId: 'e' }
    const g = guide([live], [], early, new Map([['e', { id: 'e', title: 'Budget live', status: 'scheduled' }]]))
    expect(g.slice(3, 6).map((e) => [e.title, e.startsAt, e.endsAt])).toEqual([
      ['WD', at(19, 20).getTime(), at(19, 50).getTime()],
      ['Budget live', at(19, 50).getTime(), at(20, 50).getTime()],
      ['Continuity', at(20, 50).getTime(), at(24).getTime()],
    ])
  })

  it('keeps the whole of today, and lists a day that is over only as it was scheduled', () => {
    const s = [slot('s', 'v', at(6), 50)]
    expect(guide(s, [ep('v', 'wd', 50)], at(23))).toHaveLength(6)
    expect(guide(s, [ep('v', 'wd', 50)], at(30)).map((e) => e.title)).toEqual(['WD'])
  })
})

describe('staff and public texts', () => {
  it('says what each slot needs', () => {
    const vm = new Map([['v', ep('v', 'wd', 50)]])
    expect(blockState(blocks[0]!, [], vm).state).toBe('needed')
    expect(blockState(blocks[4]!, [], vm).state).toBe('automatic')
    expect(blockState(blocks[0]!, [slot('s', 'v', at(6), 50)], vm).state).toBe('ready')
    expect(blockState(blocks[0]!, [slot('s', 'gone', at(6), 50)], vm).state).toBe('problem')
  })
  it('lists air times', () => {
    expect(airTimes('wd', table, programmes).map((t) => [t.time, t.repeat])).toEqual([['06:00', false], ['19:20', true]])
    expect(timesText(airTimes('wd', table, programmes))).toBe('Daily at 06:00 and 19:20')
    expect(timesText([])).toBe('See the TV guide')
  })
})
