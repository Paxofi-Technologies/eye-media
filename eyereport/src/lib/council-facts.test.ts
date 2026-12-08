import { describe, expect, it } from 'vitest'
import { factSchema, formatNaira, isDated, parseCsv, readImport } from './council-facts'

const now = new Date('2026-12-08T10:00:00Z')

describe('council figures', () => {
  it('checks each kind of figure', () => {
    const s = factSchema(now)
    const base = { asOf: '2026-11-20', source: 'FAAC report, October 2026' }
    expect(s.parse({ ...base, kind: 'allocation', value: '₦1,234,567,890.40', period: '2026-10' })).toMatchObject({ value: '1234567890', period: '2026-10' })
    expect(s.safeParse({ ...base, kind: 'allocation', value: '1000' }).success).toBe(false)
    expect(s.safeParse({ ...base, kind: 'allocation', value: '1000', period: '2027-01' }).success).toBe(false)
    expect(s.parse({ ...base, kind: 'population', value: '1,200,000', period: '2026-10' })).toMatchObject({ value: '1200000', period: null })
    expect(s.safeParse({ ...base, kind: 'population', value: 'many' }).success).toBe(false)
    expect(s.safeParse({ ...base, kind: 'chairman', value: 'Hon. Ada Obi', asOf: '2026-12-09' }).success).toBe(false)
    expect(s.safeParse({ ...base, kind: 'chairman', value: 'Hon. Ada Obi', sourceUrl: 'javascript:alert(1)' }).success).toBe(false)
    expect(s.safeParse({ kind: 'chairman', value: 'Hon. Ada Obi', asOf: '2026-11-20', source: '' }).success).toBe(false)
  })
  it('says when a figure is old', () => {
    expect(isDated('chairman', { asOf: '2025-11-01', period: null }, now)).toBe(true)
    expect(isDated('chairman', { asOf: '2026-01-01', period: null }, now)).toBe(false)
    expect(isDated('population', { asOf: '2024-01-01', period: null }, now)).toBe(false)
    expect(isDated('allocation', { asOf: '2026-11-20', period: '2026-10' }, now)).toBe(false)
    expect(isDated('allocation', { asOf: '2026-08-20', period: '2026-08' }, now)).toBe(true)
  })
  it('formats naira', () => {
    expect(formatNaira('1234567890')).toBe('₦1.23 billion')
    expect(formatNaira('45600000')).toBe('₦45.6 million')
    expect(formatNaira('950000')).toBe('₦950,000')
  })
  it('reads CSV with quotes', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']])
  })
  it('imports all rows or none', () => {
    const head = 'state,council,kind,value,period,as_of,source,source_url\n'
    const good = readImport(`${head}Lagos,Surulere,allocation,"1,000,000",2026-10,2026-11-20,FAAC October 2026,\nogun,IFO,chairman,Hon. Test Name,,2026-06-01,State electoral commission results,https://example.org/x\n`, now)
    expect(good.errors).toEqual([])
    expect(good.rows.map((r) => [r.state, r.council, r.value])).toEqual([['Lagos', 'surulere', '1000000'], ['Ogun', 'ifo', 'Hon. Test Name']])
    const bad = readImport(`${head}Lagos,Atlantis,population,5,,2026-01-01,NPC\nKano,Fagge,population,5,,2026-01-01,NPC\n`, now)
    expect(bad.rows).toEqual([])
    expect(bad.errors[0]).toMatch(/Line 2: no local government/)
    expect(readImport('foo,bar\n1,2', now).errors[0]).toMatch(/Missing/)
  })
})
