import { describe, expect, it } from 'vitest'
import { isInternalIp, pickClientIp } from './client-ip'

const headers = (h: Record<string, string>) => (name: string) => h[name] ?? null

describe('pickClientIp', () => {
  it('ignores a forged Cloudflare header unless the site says it is behind Cloudflare', () => {
    const h = headers({ 'cf-connecting-ip': '6.6.6.6', 'x-forwarded-for': '41.58.1.2' })
    expect(pickClientIp(h)).toEqual({ ip: '41.58.1.2', source: 'x-forwarded-for' })
    expect(pickClientIp(h, 'cf-connecting-ip')).toEqual({ ip: '6.6.6.6', source: 'trusted-header' })
  })

  it('uses the last X-Forwarded-For entry (added by the server), not the first (sent by the visitor)', () => {
    expect(pickClientIp(headers({ 'x-forwarded-for': '1.2.3.4, 9.9.9.9, 41.58.1.2' })).ip).toBe('41.58.1.2')
  })

  it('falls back to X-Real-IP, then unknown', () => {
    expect(pickClientIp(headers({ 'x-real-ip': '41.58.1.3' }))).toEqual({ ip: '41.58.1.3', source: 'x-real-ip' })
    expect(pickClientIp(headers({}))).toEqual({ ip: 'unknown', source: 'none' })
    expect(pickClientIp(headers({ 'x-forwarded-for': ' , ' }))).toEqual({ ip: 'unknown', source: 'none' })
  })

  it('falls through when the trusted header is missing, and caps length', () => {
    expect(pickClientIp(headers({ 'x-forwarded-for': '41.58.1.2' }), 'cf-connecting-ip').source).toBe('x-forwarded-for')
    expect(pickClientIp(headers({ 'x-forwarded-for': 'x'.repeat(500) })).ip).toHaveLength(64)
  })
})

describe('isInternalIp', () => {
  it('spots addresses that are not a visitor', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.0.0.4', '192.168.1.2', '172.20.0.1', 'fd00::1', 'unknown']) expect(isInternalIp(ip)).toBe(true)
    for (const ip of ['41.58.1.2', '102.89.3.4', '172.32.0.1', '2c0f:f5c0::1']) expect(isInternalIp(ip)).toBe(false)
  })
})
