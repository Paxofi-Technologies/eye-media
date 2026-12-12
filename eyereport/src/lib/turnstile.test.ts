import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain JavaScript test helper
import { startMockTurnstile } from '../../scripts/mock-turnstile.mjs'
import { checkTurnstileSecret, turnstileClient, verifyTurnstile } from './turnstile'

const form = (token?: string) => {
  const f = new FormData()
  if (token !== undefined) f.set('cf-turnstile-response', token)
  return f
}

describe('Turnstile', () => {
  let mock: { verifyUrl: string; close: () => Promise<void> }
  beforeAll(async () => {
    mock = await startMockTurnstile({ secret: 'good-secret' })
  })
  afterAll(async () => {
    for (const k of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'TURNSTILE_VERIFY_URL']) delete process.env[k]
    await mock.close()
  })

  it('is off, and lets forms through, until both keys are set', async () => {
    expect(turnstileClient()).toBeNull()
    expect(await verifyTurnstile(form(), 'login')).toBe('ok')
  })

  it('accepts a fresh answer for the right form, once', async () => {
    Object.assign(process.env, { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'good-secret', TURNSTILE_VERIFY_URL: mock.verifyUrl })
    expect(turnstileClient()?.siteKey).toBe('site')
    expect(await verifyTurnstile(form(), 'login')).toBe('missing')
    expect(await verifyTurnstile(form('pass:login:1:a'), 'login')).toBe('ok')
    expect(await verifyTurnstile(form('pass:login:1:a'), 'login')).toBe('failed') // used already
    expect(await verifyTurnstile(form('pass:join:2:b'), 'staff-login')).toBe('failed') // made for another form
    expect(await verifyTurnstile(form('fail:login:3:c'), 'login')).toBe('failed')
  })

  it('never locks people out when Cloudflare cannot be reached or the secret is wrong', async () => {
    process.env.TURNSTILE_VERIFY_URL = 'http://127.0.0.1:9/siteverify'
    expect(await verifyTurnstile(form('pass:login:4:d'), 'login')).toBe('unavailable')
    process.env.TURNSTILE_VERIFY_URL = mock.verifyUrl
    process.env.TURNSTILE_SECRET_KEY = 'wrong'
    expect(await verifyTurnstile(form('pass:login:5:e'), 'login')).toBe('unavailable')
  })

  it('checks the secret key for the setup check', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'good-secret'
    expect((await checkTurnstileSecret()).ok).toBe(true)
    process.env.TURNSTILE_SECRET_KEY = 'wrong'
    expect(await checkTurnstileSecret()).toMatchObject({ ok: false })
  })
})
