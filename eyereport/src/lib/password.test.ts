import { describe, expect, it } from 'vitest'
import { hashPassword, passwordProblem, temporaryPassword, verifyPassword } from './password'

describe('staff passwords', () => {
  it('hashes and verifies', async () => {
    const h = await hashPassword('correct horse battery')
    expect(await verifyPassword(h, 'correct horse battery')).toBe(true)
    expect(await verifyPassword(h, 'wrong')).toBe(false)
    expect(await verifyPassword(null, 'anything')).toBe(false)
  })
  it('makes readable one-time passwords that pass the rules', () => {
    const p = temporaryPassword()
    expect(p).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/)
    expect(passwordProblem(p, 'ada@eyemedia.ng')).toBeNull()
  })
  it('refuses weak passwords', () => {
    expect(passwordProblem('short', 'a@b.c')).toContain('12')
    expect(passwordProblem('ada.obi-secret-2027', 'ada.obi@eyemedia.ng')).toContain('email')
    expect(passwordProblem('aaaaaaaaaaaaaa', 'x@y.z')).toContain('repeated')
  })
})
