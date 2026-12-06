import { describe, expect, it } from 'vitest'
import { joinSchema, loginPhoneSchema, safeReportNext } from './citizen-validation'

describe('joinSchema', () => {
  const ok = { name: '  Amaka Obi ', phone: '0803 123 4567', email: ' Amaka@Example.com ', terms: 'on' }

  it('cleans what the citizen typed', () => {
    expect(joinSchema.parse(ok)).toEqual({ name: 'Amaka Obi', phone: '+2348031234567', email: 'amaka@example.com', terms: 'on' })
  })

  it('explains each problem', () => {
    const r = joinSchema.safeParse({ name: 'A', phone: '123', email: 'nope', terms: null })
    expect(r.success).toBe(false)
    const fields = r.error!.issues.map((i) => i.path[0])
    expect(fields).toEqual(expect.arrayContaining(['name', 'phone', 'email', 'terms']))
  })

  it('refuses markup in the name', () => {
    expect(joinSchema.safeParse({ ...ok, name: '<script>x</script>' }).success).toBe(false)
  })
})

describe('loginPhoneSchema', () => {
  it('normalises the number', () => {
    expect(loginPhoneSchema.parse({ phone: '+234 803 123 4567' }).phone).toBe('+2348031234567')
  })
})

describe('safeReportNext', () => {
  it('keeps EyeReport paths and refuses the rest', () => {
    expect(safeReportNext('/new')).toBe('/new')
    expect(safeReportNext('/dashboard?tab=all')).toBe('/dashboard?tab=all')
    for (const v of ['//evil.com', 'https://evil.com', '/\\evil.com', '/admin', '/api/health', '', null]) expect(safeReportNext(v), String(v)).toBe('/dashboard')
  })
})
