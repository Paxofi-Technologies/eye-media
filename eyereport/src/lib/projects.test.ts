import { describe, expect, it } from 'vitest'
import { currentProgress, newProjectReference, PROJECT_REF, projectSchema, updateSchema } from './projects'

const now = new Date('2026-12-07T12:00:00Z')
const base = {
  state: 'Lagos',
  council: 'surulere',
  title: 'Borehole at Ojuelegba market',
  type: 'borehole',
  locationText: 'Ojuelegba market, gate 2',
  description: 'A borehole was announced for the market in March but the site is still bare.',
  progress: 'no_work',
  note: 'Only a signboard; no drilling rig, no pipes.',
  observedAt: '2026-12-06T10:00',
  truthful: 'on',
}

describe('projects', () => {
  it('accepts a project in a real council', () => {
    const r = projectSchema(now).safeParse(base)
    expect(r.success).toBe(true)
    expect(r.data?.observedAt.toISOString()).toBe('2026-12-06T09:00:00.000Z')
    expect(projectSchema(now).safeParse({ ...base, council: 'atlantis' }).success).toBe(false)
    expect(projectSchema(now).safeParse({ ...base, type: 'stadium' }).success).toBe(false)
  })
  it('asks where contractor, budget or start date come from', () => {
    const r = projectSchema(now).safeParse({ ...base, budget: '₦45 million' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.path).toEqual(['source'])
    expect(projectSchema(now).safeParse({ ...base, budget: '₦45 million', source: 'Signboard at the site' }).success).toBe(true)
    expect(projectSchema(now).safeParse({ ...base, startedOn: '2027-01', source: 'x' }).success).toBe(false)
    expect(projectSchema(now).safeParse({ ...base, startedOn: '2026-03', source: 'x' }).success).toBe(true)
  })
  it('needs evidence that is not from the future', () => {
    expect(updateSchema(now).safeParse({ progress: 'ongoing', note: 'Graders on site today.', observedAt: '2026-12-08T10:00', truthful: 'on' }).success).toBe(false)
    expect(updateSchema(now).safeParse({ progress: 'ongoing', note: 'Graders on site today.', observedAt: '2026-12-07T10:00' }).success).toBe(false)
    expect(updateSchema(now).safeParse({ progress: 'ongoing', note: 'Graders on site today.', observedAt: '2026-12-07T10:00', truthful: 'on' }).success).toBe(true)
  })
  it('takes the status from the latest evidence seen, not the latest sent', () => {
    const u = (progress: 'ongoing' | 'stalled', seen: string, sent: string) => ({ progress, observedAt: new Date(seen), createdAt: new Date(sent) })
    expect(currentProgress([u('ongoing', '2026-12-01', '2026-12-01'), u('stalled', '2026-11-01', '2026-12-05')])?.progress).toBe('ongoing')
    expect(currentProgress([])).toBeNull()
  })
  it('makes references', () => expect(PROJECT_REF.test(newProjectReference())).toBe(true))
})
