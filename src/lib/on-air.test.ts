import { describe, expect, it } from 'vitest'
import { MAX_POLL_MS, MIN_POLL_MS, graphicSchema, isOnAir, kickerFor, nextPollMs, tickerItems } from './on-air'

const at = (ms: number) => new Date(ms)

describe('isOnAir', () => {
  it('is on from when it was shown until its hide time', () => {
    expect(isOnAir({ shownAt: null, hideAt: null }, 100)).toBe(false)
    expect(isOnAir({ shownAt: at(50), hideAt: null }, 100)).toBe(true)
    expect(isOnAir({ shownAt: at(50), hideAt: at(101) }, 100)).toBe(true)
    expect(isOnAir({ shownAt: at(50), hideAt: at(100) }, 100)).toBe(false)
  })
})

describe('graphicSchema', () => {
  const ok = { kind: 'name', line1: '  Amara   Okoye ', line2: ' ', holdSeconds: '8' }
  it('tidies spaces and treats an empty second line as none', () => {
    expect(graphicSchema.parse(ok)).toEqual({ kind: 'name', line1: 'Amara Okoye', line2: null, holdSeconds: 8 })
  })
  it('refuses an empty first line, long lines, unknown kinds and odd durations', () => {
    for (const bad of [{ line1: '  ' }, { line1: 'x'.repeat(91) }, { line2: 'x'.repeat(201) }, { kind: 'other' }, { holdSeconds: '9' }]) {
      expect(graphicSchema.safeParse({ ...ok, ...bad }).success).toBe(false)
    }
  })
})

it('labels a lower third by where it is shown', () => {
  expect(kickerFor('name', { city: 'Kano' })).toBe('Live from Kano')
  expect(kickerFor('topic', { city: null })).toBe('Live')
  expect(kickerFor('name', null)).toBe('Eye TV')
  expect(kickerFor('news', { city: 'Kano' })).toBe('Breaking news')
})

it('splits the moving line into items', () => {
  expect(tickerItems('one; two ;; three;')).toEqual(['one', 'two', 'three'])
  expect(tickerItems(null)).toEqual([])
})

describe('nextPollMs', () => {
  it('stays quick for a small audience', () => expect(nextPollMs(10, MIN_POLL_MS, 25)).toBe(MIN_POLL_MS))
  it('stretches so the total stays near the limit, and settles there', () => {
    const viewers = 400
    let poll = MIN_POLL_MS
    for (let i = 0; i < 5; i++) poll = nextPollMs(viewers / (poll / 1000), poll, 25)
    expect(poll).toBe(16_000)
  })
  it('never waits longer than the maximum', () => expect(nextPollMs(5000, MIN_POLL_MS, 25)).toBe(MAX_POLL_MS))
})
