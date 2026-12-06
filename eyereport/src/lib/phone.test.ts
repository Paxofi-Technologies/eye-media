import { describe, expect, it } from 'vitest'
import { formatPhone, normalizePhone } from './phone'

describe('normalizePhone', () => {
  it('turns every way of writing a Nigerian mobile number into one value', () => {
    for (const v of ['08031234567', '0803 123 4567', '0803-123-4567', '2348031234567', '+2348031234567', '+234 803 123 4567', '+234 0803 123 4567', '8031234567', '(0803) 123 4567']) {
      expect(normalizePhone(v), v).toBe('+2348031234567')
    }
    expect(normalizePhone('07061234567')).toBe('+2347061234567')
    expect(normalizePhone('09121234567')).toBe('+2349121234567')
  })

  it('accepts numbers from other countries written with their code', () => {
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123')
    expect(normalizePhone('+1 (202) 555-0143')).toBe('+12025550143')
  })

  it('refuses anything that is not a mobile number', () => {
    for (const v of ['', '12345', '0803123456', '080312345678', '01234567890', '+234 1 234 5678', 'abc', '0803 123 4567 ext 2', '+0123456789', '+'.padEnd(40, '1')]) {
      expect(normalizePhone(v), v).toBeNull()
    }
  })
})

describe('formatPhone', () => {
  it('spaces out Nigerian numbers and leaves others as they are', () => {
    expect(formatPhone('+2348031234567')).toBe('+234 803 123 4567')
    expect(formatPhone('+447700900123')).toBe('+447700900123')
  })
})
