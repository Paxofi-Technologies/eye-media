import { afterEach, describe, expect, it } from 'vitest'
import { isHttps, siteUrl } from './site'

const original = process.env.SITE_URL
afterEach(() => {
  process.env.SITE_URL = original
})

describe('siteUrl', () => {
  it('strips trailing slashes and whitespace', () => {
    process.env.SITE_URL = ' https://reports.eyemedia.ng/ '
    expect(siteUrl()).toBe('https://reports.eyemedia.ng')
    expect(isHttps()).toBe(true)
  })
  it('falls back to localhost', () => {
    delete process.env.SITE_URL
    expect(siteUrl()).toBe('http://localhost:3100')
    expect(isHttps()).toBe(false)
  })
})
