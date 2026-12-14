import { createHmac, timingSafeEqual } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { z } from 'zod'

/**
 * EyeReport → Eye TV hand-off (D47), the parts with no database: settings, signatures, the payload and the callback
 * format. The contract is docs/EYE-REPORT-INTEGRATION.md in the Eye TV repository (src/lib/eye-report-schema.ts there
 * is the strict check our payload must pass: any extra field is refused, so nothing about the citizen can cross over).
 *
 * Environment variables (cPanel → Setup Node.js App):
 *   EYE_REPORT_WEBHOOK_SECRET  the shared secret (same name and value as on Eye TV). Setting it turns the hand-off on.
 *   EYE_TV_URL                 Eye TV's address (already set for the footer link), e.g. https://webtv.eyemedia.ng
 */

export const SIGNATURE_TOLERANCE_S = 300
export const MIN_SECRET_LENGTH = 40

export function eyeTvConfig(env: Record<string, string | undefined> = process.env) {
  const secret = env.EYE_REPORT_WEBHOOK_SECRET?.trim() ?? ''
  const base = (env.EYE_TV_URL?.trim() || 'https://webtv.eyemedia.ng').replace(/\/+$/, '')
  return {
    secret,
    base,
    endpoint: `${base}/api/integrations/eye-report`,
    secretOk: secret.length >= MIN_SECRET_LENGTH,
  }
}

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`, the same scheme both ways. */
export function signBody(rawBody: string, secret: string, now = Date.now()): string {
  const t = Math.floor(now / 1000)
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')}`
}

export function verifySignature(rawBody: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false
  const parts = Object.fromEntries(header.split(',').map((p) => [p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1).trim()]))
  const t = Number(parts.t)
  if (!Number.isFinite(t) || !parts.v1 || !/^[0-9a-f]+$/i.test(parts.v1)) return false
  const expected = createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest()
  const given = Buffer.from(parts.v1, 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  return Math.abs(Math.floor(now / 1000) - t) <= SIGNATURE_TOLERANCE_S
}

/**
 * EyeReport category → Eye TV category. Anything not listed (election categories, infrastructure, other) is sent
 * without a category, so the Eye TV editor chooses.
 */
export const CATEGORY_MAP: Readonly<Record<string, string>> = {
  'traffic-transport': 'traffic-transport',
  'public-safety': 'public-safety',
  'emergency-accident': 'public-safety',
  environment: 'environment-sanitation',
  'community-news': 'community-voices',
  'public-services': 'government-policy',
}

export type HandoffPayload = {
  externalId: string
  title: string
  description?: string
  category?: string
  location?: string
  videoUrl: string
}

const clip = (s: string, max: number) => {
  const t = s.trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/**
 * Exactly the fields Eye TV accepts. The place is the public one (area, council, state): never the street address
 * the citizen typed, never the phone position, never the reporter's name or contact details.
 */
export function buildPayload(input: { reference: string; title: string; description: string; categorySlug: string; place: string; videoUrl: string }): HandoffPayload {
  const description = clip(input.description, 4000)
  const location = clip(input.place, 160)
  const category = CATEGORY_MAP[input.categorySlug]
  let title = clip(input.title.replace(/\s+/g, ' '), 200)
  if (title.length < 3) title = `EyeReport ${input.reference}`
  return {
    externalId: input.reference,
    title,
    ...(description ? { description } : {}),
    ...(category ? { category } : {}),
    ...(location ? { location } : {}),
    videoUrl: input.videoUrl,
  }
}

/** Waits between tries after Eye TV is busy or unreachable: 1, 5, 15, 60 minutes, then every 3 hours. */
export const MAX_SEND_ATTEMPTS = 10
export function retryDelayMs(attempt: number): number {
  const steps = [1, 5, 15, 60]
  return (steps[attempt - 1] ?? 180) * 60_000
}

/** How Eye TV's answer is handled. */
export function classifyResponse(status: number): 'sent' | 'retry' | 'refused' | 'signature' {
  if (status === 200 || status === 201) return 'sent'
  if (status === 401) return 'signature'
  if (status === 429 || status === 502 || status === 503 || status === 504 || status === 0 || status >= 500) return 'retry'
  return 'refused'
}

/** Eye TV's decision callback (section 5 of the contract). Unknown future events are accepted and ignored. */
export const eyeTvEventSchema = z.object({
  event: z.string().max(60),
  externalId: z.string().min(1).max(100),
  videoId: z.string().max(64).optional().nullable(),
  eyeTvUrl: z.string().max(500).optional().nullable(),
  occurredAt: z.iso.datetime({ offset: true }),
})
export type EyeTvEvent = z.infer<typeof eyeTvEventSchema>

export const EVENT_STATUS: Readonly<Record<string, 'published' | 'rejected' | 'unpublished' | undefined>> = {
  'video.published': 'published',
  'video.rejected': 'rejected',
  'video.unpublished': 'unpublished',
}

/** Only an https link on Eye TV's own site is kept, so a callback can never make us link somewhere else. */
export function safeEyeTvUrl(url: string | null | undefined, base: string): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const b = new URL(base)
    return u.protocol === 'https:' && u.host === b.host ? u.toString().slice(0, 500) : null
  } catch {
    return null
  }
}

/** POST over node:http(s), not fetch (fetch fails under the cPanel memory limit). */
export function postJson(url: string, body: string, headers: Record<string, string>, timeoutMs = 20_000): Promise<{ status: number; body: string }> {
  const u = new URL(url)
  const req = u.protocol === 'http:' ? httpRequest : httpsRequest
  return new Promise((resolve, reject) => {
    const r = req(u, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers, 'content-length': String(Buffer.byteLength(body)) }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8').slice(0, 20_000) }))
      res.on('error', reject)
    })
    r.on('timeout', () => r.destroy(new Error('no answer in time')))
    r.on('error', reject)
    r.end(body)
  })
}

/**
 * For eyereport:check-setup: sends Eye TV a correctly signed but empty hand-off. Eye TV checks the signature before
 * the content, so "400 Invalid payload" proves the secret matches, and no video is created.
 */
export async function checkEyeTvSecret(env: Record<string, string | undefined> = process.env): Promise<{ ok: boolean; note: string }> {
  const cfg = eyeTvConfig(env)
  let res: { status: number; body: string }
  try {
    res = await postJson(cfg.endpoint, '{}', { 'x-eyereport-signature': signBody('{}', cfg.secret) }, 15_000)
  } catch (e) {
    return { ok: false, note: `Could not reach ${cfg.base} (${e instanceof Error ? e.message : 'network error'}). Check EYE_TV_URL.` }
  }
  if (res.status === 400) return { ok: true, note: `Eye TV at ${cfg.base} accepted the signature. Videos of published reports will be sent.` }
  if (res.status === 401) return { ok: false, note: 'Eye TV refused the signature: EYE_REPORT_WEBHOOK_SECRET is not the same on both sites (or this server clock is wrong).' }
  if (res.status === 503) return { ok: false, note: 'Eye TV answered that its side is not set up: add EYE_REPORT_WEBHOOK_SECRET on Eye TV too.' }
  if (res.status === 404) return { ok: false, note: `${cfg.base} has no EyeReport hand-off address. Check EYE_TV_URL is the Eye TV site.` }
  return { ok: false, note: `Eye TV answered HTTP ${res.status}. Try again later.` }
}
