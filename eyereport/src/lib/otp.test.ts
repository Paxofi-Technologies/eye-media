import { describe, expect, it } from 'vitest'
import { checkCode, cleanCode, hashCode, MAX_ATTEMPTS, newCode, triesLeft, type Challenge } from './otp'

const NOW = new Date('2026-12-07T10:00:00Z')
const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'c1',
  citizenId: 'u1',
  codeHash: hashCode('c1', '123456'),
  attempts: 1,
  expiresAt: new Date(NOW.getTime() + 60_000),
  ...over,
})

describe('codes', () => {
  it('are 6 digits, leading zeros kept', () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^\d{6}$/)
  })

  it('accepts what people type or paste', () => {
    expect(cleanCode(' 123 456 ')).toBe('123456')
    expect(cleanCode('123-456')).toBe('123456')
    expect(cleanCode('１２３４５６')).toBe('123456')
    expect(cleanCode('12345')).toBeNull()
    expect(cleanCode('12345a')).toBeNull()
    expect(cleanCode(null)).toBeNull()
  })

  it('hash differently per challenge', () => {
    expect(hashCode('a', '123456')).not.toBe(hashCode('b', '123456'))
  })
})

describe('checkCode', () => {
  it('accepts the right code once', () => {
    expect(checkCode(challenge(), '123456', NOW)).toBe('ok')
    expect(checkCode(challenge(), '654321', NOW)).toBe('wrong')
  })

  it('refuses an expired code even when it is right', () => {
    expect(checkCode(challenge({ expiresAt: NOW }), '123456', NOW)).toBe('expired')
  })

  it('locks after the last try', () => {
    expect(checkCode(challenge({ attempts: MAX_ATTEMPTS }), '123456', NOW)).toBe('ok')
    expect(checkCode(challenge({ attempts: MAX_ATTEMPTS + 1 }), '123456', NOW)).toBe('locked')
    expect(triesLeft(MAX_ATTEMPTS + 1)).toBe(0)
  })

  it('never accepts a request that matched no account', () => {
    expect(checkCode(challenge({ citizenId: null }), '123456', NOW)).toBe('wrong')
  })
})
