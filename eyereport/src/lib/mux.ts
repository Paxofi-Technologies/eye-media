import 'server-only'
import { createHmac, createSign, timingSafeEqual } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

/**
 * Mux Video for EyeReport videos (D42). Same Mux account as Eye TV is fine, but a separate Mux *environment* keeps
 * citizen uploads apart from Eye TV's library and billing lines.
 *
 * Calls use node:https, not fetch: fetch (undici) fails with "Cannot allocate Wasm memory" under the cPanel
 * host's memory limit (as with Brevo, D-mail).
 *
 * Environment variables (cPanel → Setup Node.js App):
 *   MUX_TOKEN_ID / MUX_TOKEN_SECRET               API access token (Mux Video: read + write)
 *   MUX_SIGNING_KEY_ID / MUX_SIGNING_KEY_PRIVATE  signing key: every EyeReport video is private (signed playback)
 *   MUX_WEBHOOK_SECRET                            optional: lets Mux tell us when a video is ready (else we ask)
 *   MUX_VIDEO_QUALITY                             optional: basic (default: cheapest) | plus | premium
 *   MUX_API_BASE                                  tests only
 */

export function muxConfigured(env: NodeJS.ProcessEnv = process.env) {
  return {
    api: !!(env.MUX_TOKEN_ID?.trim() && env.MUX_TOKEN_SECRET?.trim()),
    signing: !!(env.MUX_SIGNING_KEY_ID?.trim() && env.MUX_SIGNING_KEY_PRIVATE?.trim()),
    webhook: !!env.MUX_WEBHOOK_SECRET?.trim(),
  }
}

/** Video upload needs the API token and the signing key (videos are private until their report is published). */
export function videosEnabled(): boolean {
  const c = muxConfigured()
  return c.api && c.signing
}

export class MuxError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const base = () => (process.env.MUX_API_BASE?.trim() || 'https://api.mux.com').replace(/\/+$/, '')

function call(method: string, url: string, headers: Record<string, string>, body?: string): Promise<{ status: number; body: string }> {
  const u = new URL(url)
  const req = u.protocol === 'http:' ? httpRequest : httpsRequest
  return new Promise((resolve, reject) => {
    const r = req(u, { method, headers: { ...headers, ...(body ? { 'content-length': String(Buffer.byteLength(body)) } : {}) }, timeout: 15_000 }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }))
      res.on('error', reject)
    })
    r.on('timeout', () => r.destroy(new Error('Mux did not answer in time')))
    r.on('error', reject)
    r.end(body)
  })
}

export async function muxRequest<T>(method: string, path: string, body?: Record<string, unknown>): Promise<T> {
  const id = process.env.MUX_TOKEN_ID?.trim()
  const secret = process.env.MUX_TOKEN_SECRET?.trim()
  if (!id || !secret) throw new MuxError('Mux is not connected (MUX_TOKEN_ID / MUX_TOKEN_SECRET).', 503)
  let res: { status: number; body: string }
  try {
    res = await call(
      method,
      `${base()}${path}`,
      { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      body ? JSON.stringify(body) : undefined,
    )
  } catch {
    throw new MuxError('Could not reach Mux.', 502)
  }
  if (res.status === 204) return {} as T
  let json: { data?: unknown; error?: { messages?: string[]; type?: string } } | null = null
  try {
    json = JSON.parse(res.body)
  } catch {
    /* not JSON */
  }
  if (res.status < 200 || res.status >= 300) {
    const detail = json?.error?.messages?.join(' ') || json?.error?.type || `HTTP ${res.status}`
    const hint = res.status === 401 ? ' (the access token is wrong or revoked)' : res.status === 403 ? ' (the token lacks permission)' : ''
    throw new MuxError(`Mux said: ${detail}${hint}`, res.status)
  }
  return (json?.data ?? {}) as T
}

export type MuxDirectUpload = { id: string; url: string; status: string; asset_id?: string }
export type MuxAsset = {
  id: string
  status: 'preparing' | 'ready' | 'errored'
  duration?: number
  passthrough?: string
  playback_ids?: { id: string; policy: string }[]
  errors?: { messages?: string[] }
  /** MP4 copies (D47). Newer assets list one file per requested resolution; older ones (mp4_support) one set. */
  static_renditions?: { status?: string; files?: MuxStaticFile[] }
}
export type MuxStaticFile = { id?: string; name: string; status?: string; resolution?: string; ext?: string }

export function createDirectUpload(input: { corsOrigin: string; passthrough: string }) {
  return muxRequest<MuxDirectUpload>('POST', '/video/v1/uploads', {
    cors_origin: input.corsOrigin,
    new_asset_settings: {
      playback_policy: ['signed'],
      passthrough: input.passthrough,
      video_quality: process.env.MUX_VIDEO_QUALITY?.trim() || 'basic',
      max_resolution_tier: '1080p',
    },
  })
}

export const getDirectUpload = (id: string) => muxRequest<MuxDirectUpload>('GET', `/video/v1/uploads/${encodeURIComponent(id)}`)
export const cancelDirectUpload = (id: string) => muxRequest('PUT', `/video/v1/uploads/${encodeURIComponent(id)}/cancel`)
export const getAsset = (id: string) => muxRequest<MuxAsset>('GET', `/video/v1/assets/${encodeURIComponent(id)}`)
export const deleteAsset = (id: string) => muxRequest('DELETE', `/video/v1/assets/${encodeURIComponent(id)}`)

/* -------------------------- signed playback (JWT RS256) -------------------------- */

export type TokenAudience = 'v' | 't'

function privateKeyPem(value: string): string {
  const v = value.trim()
  return v.startsWith('-----BEGIN') ? v : Buffer.from(v, 'base64').toString('utf8')
}

export function signPlaybackToken(playbackId: string, audience: TokenAudience, ttlSeconds: number, now = Date.now()): string {
  const kid = process.env.MUX_SIGNING_KEY_ID?.trim()
  const key = process.env.MUX_SIGNING_KEY_PRIVATE
  if (!kid || !key) throw new MuxError('Mux signing key is not configured.', 503)
  const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url')
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }))
  const body = b64(JSON.stringify({ sub: playbackId, aud: audience, exp: Math.floor(now / 1000) + ttlSeconds, kid }))
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKeyPem(key))
  return `${head}.${body}.${b64(sig)}`
}

/* ------------------------------- webhook signature ------------------------------- */

/** Mux-Signature: `t=<unix seconds>,v1=<hex hmac-sha256 of "<t>.<body>">`, within 5 minutes. */
export function verifyWebhook(rawBody: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((p) => [p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1).trim()]))
  const t = Number(parts.t)
  if (!Number.isFinite(t) || !parts.v1 || !/^[0-9a-f]+$/i.test(parts.v1)) return false
  const expected = createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest()
  const given = Buffer.from(parts.v1, 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  return Math.abs(Math.floor(now / 1000) - t) <= 300
}

/* ------------------------------ MP4 copies (Eye TV, D47) ------------------------------ */

const MP4_NAMES = ['highest.mp4', 'capped-1080p.mp4', 'high.mp4']

/** The best downloadable MP4 Mux has made for this asset, and whether it is ready yet. */
export function mp4Of(asset: Pick<MuxAsset, 'static_renditions'>): { name: string; ready: boolean; errored: boolean } | null {
  const sr = asset.static_renditions
  const files = sr?.files ?? []
  for (const name of MP4_NAMES) {
    const f = files.find((x) => x.name === name)
    if (!f) continue
    const status = f.status ?? sr?.status
    return { name, ready: status === 'ready', errored: status === 'errored' || status === 'skipped' || status === 'disabled' }
  }
  if (sr?.status === 'errored' || sr?.status === 'disabled') return { name: '', ready: false, errored: true }
  return null
}

/**
 * Asks Mux for an MP4 copy of one asset (only for videos sent to Eye TV, so storage stays small). Uses the current
 * static-renditions call, and the older mp4_support setting on accounts that do not have it. "Already exists" is fine.
 */
export async function requestMp4(assetId: string): Promise<void> {
  const enc = encodeURIComponent(assetId)
  try {
    await muxRequest('POST', `/video/v1/assets/${enc}/static-renditions`, { resolution: 'highest' })
  } catch (e) {
    if (!(e instanceof MuxError) || (e.status !== 400 && e.status !== 404 && e.status !== 409)) throw e
    if (/already/i.test(e.message)) return
    try {
      await muxRequest('PUT', `/video/v1/assets/${enc}/mp4-support`, { mp4_support: 'capped-1080p' })
    } catch (e2) {
      if (e2 instanceof MuxError && /already/i.test(e2.message)) return
      throw e2
    }
  }
}

/** A time-limited https link to the MP4 that Eye TV (through its own Mux) can download. */
export function signedMp4Url(playbackId: string, fileName: string, ttlSeconds = 12 * 60 * 60): string {
  return `https://stream.mux.com/${encodeURIComponent(playbackId)}/${fileName}?token=${signPlaybackToken(playbackId, 'v', ttlSeconds)}`
}
