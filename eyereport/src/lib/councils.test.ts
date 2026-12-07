import { describe, expect, it } from 'vitest'
import { COUNCILS, STATES, councilLabel, councilsIn, findCouncil, lcdasOf, matchCouncil, stateBySlug } from './councils'
import { NG_STATES } from './report-validation'

describe('councils', () => {
  it('has the 774 LGAs, Lagos LCDAs, every state and the FCT', () => {
    expect(COUNCILS.filter((c) => c.kind === 'lga')).toHaveLength(774)
    expect(COUNCILS.filter((c) => c.kind === 'lcda')).toHaveLength(37)
    expect(STATES.map((s) => s.state).sort()).toEqual([...NG_STATES].sort())
    expect(councilsIn('Lagos').filter((c) => c.kind === 'lga')).toHaveLength(20)
    expect(councilsIn('Kano')).toHaveLength(44)
  })
  it('gives each council a unique address within its state', () => {
    const keys = COUNCILS.map((c) => `${c.state}|${c.slug}`)
    expect(new Set(keys).size).toBe(keys.length)
    expect(COUNCILS.every((c) => /^[a-z0-9-]+$/.test(c.slug))).toBe(true)
    expect(stateBySlug('fct')?.state).toBe('FCT (Abuja)')
    expect(stateBySlug('akwa-ibom')?.state).toBe('Akwa Ibom')
  })
  it('links LCDAs to their LGA', () => {
    const kosofe = findCouncil('Lagos', 'kosofe')!
    expect(lcdasOf(kosofe).map((c) => c.name).sort()).toEqual(['Agboyi-Ketu', 'Ikosi-Isheri'])
    expect(councilLabel(findCouncil('Lagos', 'ikosi-isheri')!)).toBe('Ikosi-Isheri LCDA (Kosofe)')
    expect(councilLabel(findCouncil('Ogun', 'ifo')!)).toBe('Ifo LGA')
    expect(COUNCILS.filter((c) => c.kind === 'lcda').every((c) => findCouncil('Lagos', c.parent))).toBe(true)
  })
  it('matches the free-text areas of older reports', () => {
    expect(matchCouncil('Ogun', 'IFO')?.slug).toBe('ifo')
    expect(matchCouncil('Lagos', 'Eti Osa')?.slug).toBe('eti-osa')
    expect(matchCouncil('Lagos', ' surulere LGA ')?.slug).toBe('surulere')
    expect(matchCouncil('Bauchi', "Jama'are")?.slug).toBe('jamaare')
    expect(matchCouncil('Lagos', 'Bode Thomas Street')).toBeNull()
    expect(matchCouncil('Ogun', 'Surulere')).toBeNull()
    expect(matchCouncil('Ogun', null)).toBeNull()
  })
})
