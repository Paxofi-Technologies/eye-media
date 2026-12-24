import { describe, expect, it } from 'vitest'
import { REJECTED_RETENTION_DAYS, rejectedCutoff, rejectedDeleteAfter } from './retention'

describe('retention', () => {
  it('deletes rejected reports one year after the decision', () => {
    expect(REJECTED_RETENTION_DAYS).toBe(365)
    expect(rejectedDeleteAfter(new Date('2026-12-24T10:00:00Z')).toISOString()).toBe('2027-12-24T10:00:00.000Z')
    expect(rejectedCutoff(new Date('2027-12-24T10:00:00Z')).toISOString()).toBe('2026-12-24T10:00:00.000Z')
  })
  it('a report is due exactly when its delete date has passed', () => {
    const decided = new Date('2026-03-01T00:00:00Z')
    const due = rejectedDeleteAfter(decided)
    expect(decided < rejectedCutoff(due)).toBe(false)
    expect(decided < rejectedCutoff(new Date(due.getTime() + 1))).toBe(true)
  })
})
