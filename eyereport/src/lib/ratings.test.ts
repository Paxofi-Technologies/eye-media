import { describe, expect, it } from 'vitest'
import { addMonths, formatScore, isMonth, lagosMonth, monthLabel, periodMonths, ratingMean, ratingSchema } from './ratings'

describe('council ratings', () => {
  it('counts months in Lagos time', () => {
    expect(lagosMonth(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12')
    expect(lagosMonth(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
    expect(addMonths('2026-12', -11)).toBe('2026-01')
    expect(monthLabel('2026-12')).toBe('December 2026')
    expect(isMonth('2026-13')).toBe(false)
  })
  it('takes 1 to 5 stars or Not sure, and needs at least three areas', () => {
    const ok = ratingSchema.parse({ infrastructure: '2', water: '5', health: '0', governance: '1', comment: '  ' })
    expect([ok.infrastructure, ok.water, ok.health, ok.governance, ok.comment]).toEqual([2, 5, null, 1, null])
    expect(ratingSchema.safeParse({ infrastructure: '2', water: '5' }).success).toBe(false)
    expect(ratingSchema.safeParse({ infrastructure: '6', water: '5', health: '1' }).success).toBe(false)
    expect(ratingSchema.safeParse({ infrastructure: '2', water: '5', health: '1', comment: 'x'.repeat(501) }).success).toBe(false)
  })
  it('averages only the areas rated', () => {
    expect(ratingMean({ infrastructure: 2, water: 4, health: null })).toBe(3)
    expect(ratingMean({})).toBeNull()
    expect(formatScore(3.456)).toBe('3.5')
    expect(formatScore(null)).toBe('–')
  })
  it('turns a period into its months', () => {
    const at = new Date('2026-12-07T10:00:00Z')
    expect(periodMonths('month', at)).toEqual(['2026-12'])
    expect(periodMonths('last', at)).toEqual(['2026-11'])
    const year = periodMonths('year', at)
    expect(year).toHaveLength(12)
    expect([year[0], year[11]]).toEqual(['2026-12', '2026-01'])
  })
})
