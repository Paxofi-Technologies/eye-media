import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildPayload, CATEGORY_MAP, classifyResponse, eyeTvConfig, eyeTvEventSchema, retryDelayMs, safeEyeTvUrl, signBody, verifySignature } from './eyetv'
import { vi } from 'vitest'
vi.mock('server-only', () => ({}))
const { mp4Of } = await import('./mux')

const SECRET = 'a'.repeat(64)

describe('eyetv signatures', () => {
  it('signs exactly as Eye TV checks: hex HMAC-SHA256 of "<t>.<body>"', () => {
    const body = '{"externalId":"ER-ABC123"}'
    const header = signBody(body, SECRET, 1_700_000_000_000)
    expect(header).toBe(`t=1700000000,v1=${createHmac('sha256', SECRET).update(`1700000000.${body}`).digest('hex')}`)
  })
  it('accepts its own signature within 5 minutes and refuses tampering, other secrets and old ones', () => {
    const body = '{"event":"video.published"}'
    const now = 1_700_000_000_000
    const header = signBody(body, SECRET, now)
    expect(verifySignature(body, header, SECRET, now + 299_000)).toBe(true)
    expect(verifySignature(body, header, SECRET, now + 301_000)).toBe(false)
    expect(verifySignature(body + ' ', header, SECRET, now)).toBe(false)
    expect(verifySignature(body, header, 'b'.repeat(64), now)).toBe(false)
    expect(verifySignature(body, null, SECRET, now)).toBe(false)
    expect(verifySignature(body, 't=1700000000,v1=zz', SECRET, now)).toBe(false)
    expect(verifySignature(body, header, '', now)).toBe(false)
  })
})

describe('eyetv payload', () => {
  const base = { reference: 'ER-7K4P2Q', title: 'Pothole on Ojota flyover', description: 'Big hole.', categorySlug: 'traffic-transport', place: 'Ojota, Kosofe, Lagos', videoUrl: 'https://stream.mux.com/p/highest.mp4?token=x' }
  it('sends only the fields Eye TV allows', () => {
    expect(buildPayload(base)).toEqual({ externalId: 'ER-7K4P2Q', title: 'Pothole on Ojota flyover', description: 'Big hole.', category: 'traffic-transport', location: 'Ojota, Kosofe, Lagos', videoUrl: base.videoUrl })
  })
  it('maps categories, and leaves others for the Eye TV editor', () => {
    expect(buildPayload({ ...base, categorySlug: 'emergency-accident' }).category).toBe('public-safety')
    expect(buildPayload({ ...base, categorySlug: 'environment' }).category).toBe('environment-sanitation')
    expect(buildPayload({ ...base, categorySlug: 'vote-buying' })).not.toHaveProperty('category')
    expect(buildPayload({ ...base, categorySlug: 'infrastructure' })).not.toHaveProperty('category')
    for (const v of Object.values(CATEGORY_MAP)) expect(['traffic-transport', 'public-safety', 'community-voices', 'environment-sanitation', 'government-policy']).toContain(v)
  })
  it('keeps within Eye TV limits', () => {
    const p = buildPayload({ ...base, title: 'x'.repeat(300), description: 'y'.repeat(5000), place: 'z'.repeat(200) })
    expect(p.title.length).toBe(200)
    expect(p.description!.length).toBe(4000)
    expect(p.location!.length).toBe(160)
    expect(buildPayload({ ...base, title: 'Hi' }).title).toBe('EyeReport ER-7K4P2Q')
    expect(buildPayload({ ...base, description: '  ', place: '' })).toEqual({ externalId: 'ER-7K4P2Q', title: base.title, category: 'traffic-transport', videoUrl: base.videoUrl })
  })
})

describe('eyetv answers and callbacks', () => {
  it('retries busy answers, stops on refusals', () => {
    expect(classifyResponse(201)).toBe('sent')
    expect(classifyResponse(200)).toBe('sent')
    for (const s of [0, 429, 500, 502, 503]) expect(classifyResponse(s)).toBe('retry')
    for (const s of [400, 413, 422]) expect(classifyResponse(s)).toBe('refused')
    expect(classifyResponse(401)).toBe('signature')
    expect([1, 2, 3, 4, 5].map(retryDelayMs)).toEqual([60_000, 300_000, 900_000, 3_600_000, 10_800_000])
  })
  it('reads Eye TV events, including ones we do not use', () => {
    expect(eyeTvEventSchema.safeParse({ event: 'video.published', externalId: 'ER-7K4P2Q', videoId: 'v1', eyeTvUrl: 'https://webtv.eyemedia.ng/tv/x', occurredAt: '2026-10-19T17:02:11.000Z' }).success).toBe(true)
    expect(eyeTvEventSchema.safeParse({ event: 'video.approved', externalId: 'ER-7K4P2Q', videoId: 'v1', eyeTvUrl: null, occurredAt: '2026-10-19T17:02:11.000Z' }).success).toBe(true)
    expect(eyeTvEventSchema.safeParse({ event: 'video.published', externalId: 'ER-7K4P2Q', occurredAt: 'yesterday' }).success).toBe(false)
  })
  it('only keeps https links on the Eye TV site', () => {
    const b = 'https://webtv.eyemedia.ng'
    expect(safeEyeTvUrl('https://webtv.eyemedia.ng/tv/pothole-ab12c', b)).toBe('https://webtv.eyemedia.ng/tv/pothole-ab12c')
    expect(safeEyeTvUrl('http://webtv.eyemedia.ng/tv/x', b)).toBeNull()
    expect(safeEyeTvUrl('https://evil.example/tv/x', b)).toBeNull()
    expect(safeEyeTvUrl('javascript:alert(1)', b)).toBeNull()
    expect(safeEyeTvUrl(null, b)).toBeNull()
  })
  it('is on only with a long enough secret', () => {
    expect(eyeTvConfig({}).secretOk).toBe(false)
    expect(eyeTvConfig({ EYE_REPORT_WEBHOOK_SECRET: 'short' }).secretOk).toBe(false)
    const c = eyeTvConfig({ EYE_REPORT_WEBHOOK_SECRET: SECRET, EYE_TV_URL: 'https://webtv.eyemedia.ng/' })
    expect(c.secretOk).toBe(true)
    expect(c.endpoint).toBe('https://webtv.eyemedia.ng/api/integrations/eye-report')
  })
})

describe('mux mp4 copies', () => {
  it('finds the best ready MP4', () => {
    expect(mp4Of({})).toBeNull()
    expect(mp4Of({ static_renditions: { files: [{ name: 'highest.mp4', status: 'preparing' }] } })).toEqual({ name: 'highest.mp4', ready: false, errored: false })
    expect(mp4Of({ static_renditions: { files: [{ name: 'highest.mp4', status: 'ready' }] } })).toEqual({ name: 'highest.mp4', ready: true, errored: false })
    expect(mp4Of({ static_renditions: { status: 'ready', files: [{ name: 'capped-1080p.mp4' }] } })).toEqual({ name: 'capped-1080p.mp4', ready: true, errored: false })
    expect(mp4Of({ static_renditions: { files: [{ name: 'highest.mp4', status: 'errored' }] } })?.errored).toBe(true)
    expect(mp4Of({ static_renditions: { status: 'errored' } })?.errored).toBe(true)
  })
})
