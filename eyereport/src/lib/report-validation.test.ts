import { describe, expect, it } from 'vitest'
import { newReference, parseLagosLocal, reportSchema, toLagosLocal } from './report-validation'

const NOW = new Date('2026-12-07T12:00:00Z') // 13:00 in Lagos

const base = {
  category: 'vote-buying',
  title: 'Money shared at polling unit',
  description: 'Two men were handing out cash to voters in the queue at about 10am.',
  occurredAt: '2026-12-07T10:00',
  state: 'Lagos',
  council: 'surulere',
  area: 'Bode Thomas',
  locationText: 'Ward 4 primary school',
  pollingUnit: '',
  latitude: '',
  longitude: '',
  accuracy: '',
  showName: null,
  truthful: 'on',
  photos: [],
}

describe('Lagos time', () => {
  it('reads the form value as Lagos time', () => {
    expect(parseLagosLocal('2026-12-07T10:00')?.toISOString()).toBe('2026-12-07T09:00:00.000Z')
    expect(toLagosLocal(NOW)).toBe('2026-12-07T13:00')
  })

  it('refuses impossible dates', () => {
    expect(parseLagosLocal('2026-02-30T10:00')).toBeNull()
    expect(parseLagosLocal('yesterday')).toBeNull()
  })
})

describe('reportSchema', () => {
  it('accepts a complete report and cleans it', () => {
    const r = reportSchema(NOW).parse(base)
    expect(r.occurredAt.toISOString()).toBe('2026-12-07T09:00:00.000Z')
    expect(r.pollingUnit).toBeNull()
    expect(r.showName).toBe(false)
    expect(r.latitude).toBeNull()
  })

  it('keeps a shared location only when both coordinates are there', () => {
    const r = reportSchema(NOW).parse({ ...base, latitude: '6.5243793', longitude: '3.3792057', accuracy: '18.6' })
    expect([r.latitude, r.longitude, r.accuracy]).toEqual([6.524379, 3.379206, 19])
    expect(reportSchema(NOW).parse({ ...base, latitude: '6.5', longitude: '' }).latitude).toBeNull()
  })

  it('explains each problem', () => {
    const r = reportSchema(NOW).safeParse({ ...base, title: 'Hi', description: 'short', occurredAt: '2026-12-08T10:00', state: 'Atlantis', locationText: '', truthful: null })
    const fields = r.error!.issues.map((i) => i.path[0])
    expect(fields).toEqual(expect.arrayContaining(['title', 'description', 'occurredAt', 'state', 'locationText', 'truthful']))
  })

  it('needs a local government in the chosen state, shown with the other problems', () => {
    expect(reportSchema(NOW).parse(base).council).toBe('surulere')
    const wrongState = reportSchema(NOW).safeParse({ ...base, state: 'Ogun' })
    expect(wrongState.error!.issues.map((i) => i.path[0])).toEqual(['council'])
    const several = reportSchema(NOW).safeParse({ ...base, council: '', title: 'Hi' })
    expect(several.error!.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(['title', 'council']))
  })

  it('refuses events older than a year and too many photos', () => {
    expect(reportSchema(NOW).safeParse({ ...base, occurredAt: '2025-11-01T10:00' }).success).toBe(false)
    const ids = Array.from({ length: 6 }, () => crypto.randomUUID())
    expect(reportSchema(NOW).safeParse({ ...base, photos: ids }).success).toBe(false)
  })
})

describe('newReference', () => {
  it('looks like ER-7K4P2Q', () => {
    expect(newReference()).toMatch(/^ER-[0-9A-HJKMNP-TV-Z]{6}$/)
  })
})
