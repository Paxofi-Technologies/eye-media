import { describe, expect, it } from 'vitest'
import { concurrentByMinute, formatViewerTime, KEY_GRACE_MS, MINUTE_MS, programmeStats, RecentItems, SID_PATTERN, ViewingTally } from './viewing'

const T = Date.UTC(2026, 11, 5, 10, 0, 0)
const prog = { title: 'Morning News', state: 'program' }

describe('ViewingTally', () => {
  it('counts a viewer once per minute', () => {
    const t = new ViewingTally()
    expect(t.beat('tab-aaaaaaaa', 'slot:1', prog, T + 1_000)).toBe(true)
    expect(t.beat('tab-aaaaaaaa', 'slot:1', prog, T + 46_000)).toBe(false)
    expect(t.beat('tab-bbbbbbbb', 'slot:1', prog, T + 50_000)).toBe(true)
    expect(t.beat('tab-aaaaaaaa', 'slot:1', prog, T + MINUTE_MS + 31_000)).toBe(true)
    const rows = t.drain()
    expect(rows.map((r) => [r.minute.getTime(), r.viewers])).toEqual([
      [T, 2],
      [T + MINUTE_MS, 1],
    ])
    expect(t.drain()).toEqual([])
  })

  it('counts a viewer against one item in a minute where the programme changes', () => {
    const t = new ViewingTally()
    t.beat('tab-aaaaaaaa', 'slot:1', prog, T + 10_000)
    expect(t.beat('tab-aaaaaaaa', 'slot:2', { title: 'Sport', state: 'program' }, T + 55_000)).toBe(false)
    expect(t.drain()).toHaveLength(1)
  })

  it('puts counts back after a failed write', () => {
    const t = new ViewingTally()
    t.beat('tab-aaaaaaaa', 'slot:1', prog, T)
    const rows = t.drain()
    t.beat('tab-bbbbbbbb', 'slot:1', prog, T + 5_000)
    t.restore(rows)
    expect(t.drain()[0]?.viewers).toBe(2)
  })
})

describe('RecentItems', () => {
  it('accepts items on air or just finished, and only states where something plays', () => {
    const r = new RecentItems()
    r.note('slot:1', prog, T + MINUTE_MS)
    r.note('off', { title: null, state: 'off_air' }, T + MINUTE_MS)
    r.note('soon:1', { title: 'Debate', state: 'starting_soon' }, T + MINUTE_MS)
    expect(r.get('slot:1', T)).toEqual(prog)
    expect(r.get('slot:1', T + MINUTE_MS + KEY_GRACE_MS)).toEqual(prog)
    expect(r.get('slot:1', T + MINUTE_MS + KEY_GRACE_MS + 1)).toBeNull()
    expect(r.get('off', T)).toBeNull()
    expect(r.get('soon:1', T)).toBeNull()
    expect(r.get('slot:999', T)).toBeNull()
  })
})

describe('SID_PATTERN', () => {
  it('refuses odd ids', () => {
    expect(SID_PATTERN.test('a1b2c3d4-e5f6')).toBe(true)
    expect(SID_PATTERN.test('short')).toBe(false)
    expect(SID_PATTERN.test('x'.repeat(65))).toBe(false)
    expect(SID_PATTERN.test("abc'; DROP TABLE x;--")).toBe(false)
  })
})

describe('reports', () => {
  const rows = [
    { minute: new Date(T), itemKey: 'slot:1', title: 'Morning News', state: 'program', viewers: 10 },
    { minute: new Date(T + MINUTE_MS), itemKey: 'slot:1', title: 'Morning News', state: 'program', viewers: 20 },
    { minute: new Date(T + MINUTE_MS), itemKey: 'live:9', title: 'Debate', state: 'live', viewers: 5 },
  ]

  it('summarises each airing', () => {
    const [a, b] = programmeStats(rows)
    expect(a).toMatchObject({ itemKey: 'slot:1', minutes: 2, viewerMinutes: 30, peak: 20, average: 15 })
    expect(b).toMatchObject({ itemKey: 'live:9', minutes: 1, viewerMinutes: 5, peak: 5, average: 5 })
  })

  it('adds items up per minute', () => {
    expect([...concurrentByMinute(rows)]).toEqual([
      [T, 10],
      [T + MINUTE_MS, 25],
    ])
  })
})

describe('formatViewerTime', () => {
  it('shows minutes under an hour and hours with one decimal above', () => {
    expect(formatViewerTime(0)).toBe('0 min')
    expect(formatViewerTime(1)).toBe('1 min')
    expect(formatViewerTime(59)).toBe('59 min')
    expect(formatViewerTime(60)).toBe('1 h')
    expect(formatViewerTime(90)).toBe('1.5 h')
    expect(formatViewerTime(8873)).toBe('147.9 h')
    expect(formatViewerTime(600_000)).toBe('10,000 h')
  })
})
