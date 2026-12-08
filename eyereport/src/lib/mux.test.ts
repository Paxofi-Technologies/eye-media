import { createHmac, createVerify, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { signPlaybackToken, verifyWebhook, muxConfigured } = await import('./mux')

describe('mux', () => {
  it('signs playback tokens Mux can check', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    process.env.MUX_SIGNING_KEY_ID = 'kid1'
    process.env.MUX_SIGNING_KEY_PRIVATE = Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64')
    const token = signPlaybackToken('pb123', 'v', 3600, 1_700_000_000_000)
    const [h, b, s] = token.split('.')
    expect(JSON.parse(Buffer.from(b!, 'base64url').toString())).toEqual({ sub: 'pb123', aud: 'v', exp: 1_700_003_600, kid: 'kid1' })
    expect(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(s!, 'base64url'))).toBe(true)
  })
  it('checks webhook signatures and their age', () => {
    const body = '{"type":"video.asset.ready"}'
    const t = 1_700_000_000
    const v1 = createHmac('sha256', 'sec').update(`${t}.${body}`).digest('hex')
    expect(verifyWebhook(body, `t=${t},v1=${v1}`, 'sec', t * 1000)).toBe(true)
    expect(verifyWebhook(body, `t=${t},v1=${v1}`, 'other', t * 1000)).toBe(false)
    expect(verifyWebhook(body, `t=${t},v1=${v1}`, 'sec', (t + 301) * 1000)).toBe(false)
    expect(verifyWebhook(body, 't=1,v1=zz', 'sec', t * 1000)).toBe(false)
    expect(verifyWebhook(body, null, 'sec')).toBe(false)
  })
  it('knows what is configured', () => {
    expect(muxConfigured({ MUX_TOKEN_ID: 'a', MUX_TOKEN_SECRET: 'b' } as unknown as NodeJS.ProcessEnv)).toEqual({ api: true, signing: false, webhook: false })
  })
})
