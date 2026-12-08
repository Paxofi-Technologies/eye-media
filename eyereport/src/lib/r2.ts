import { createHash, createHmac } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'

/**
 * A minimal Cloudflare R2 client (S3 API, AWS Signature Version 4) for private photo storage (D44).
 * Uses node:http(s), not fetch: on cPanel, fetch fails under the memory limit ("Cannot allocate Wasm memory").
 * No 'server-only' here, so the cPanel scripts (eyereport:move-photos-to-r2, eyereport:check-setup) can use it too.
 *
 *   R2_ACCOUNT_ID          Cloudflare account ID (R2 → Overview)
 *   R2_ACCESS_KEY_ID       R2 API token: Access Key ID
 *   R2_SECRET_ACCESS_KEY   R2 API token: Secret Access Key
 *   R2_BUCKET              the private bucket, e.g. eyereport-media
 *   R2_ENDPOINT            tests only: replaces https://<account>.r2.cloudflarestorage.com
 */
export type R2Config = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string }

export function r2Config(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const account = env.R2_ACCOUNT_ID?.trim()
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim()
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim()
  const bucket = env.R2_BUCKET?.trim()
  const endpoint = env.R2_ENDPOINT?.trim() || (account ? `https://${account}.r2.cloudflarestorage.com` : '')
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null
  return { endpoint: endpoint.replace(/\/+$/, ''), bucket, accessKeyId, secretAccessKey }
}

export class R2Error extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest()
/** S3 path encoding: every byte except unreserved characters, keeping '/'. */
const encodePath = (p: string) => p.split('/').map((s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/')

/**
 * Signs a request (AWS SigV4, header form). Exported for the test against AWS's published example.
 * `headers` must hold every header to sign, in lower case, including host, x-amz-date and x-amz-content-sha256.
 */
export function signV4(input: { method: string; path: string; query?: string; headers: Record<string, string>; accessKeyId: string; secretAccessKey: string; region: string; service: string }) {
  const amzDate = input.headers['x-amz-date']!
  const day = amzDate.slice(0, 8)
  const names = Object.keys(input.headers).map((h) => h.toLowerCase()).sort()
  const canonicalHeaders = names.map((h) => `${h}:${String(input.headers[h]).trim().replace(/\s+/g, ' ')}\n`).join('')
  const signedHeaders = names.join(';')
  const canonical = [input.method, input.path, input.query ?? '', canonicalHeaders, signedHeaders, input.headers['x-amz-content-sha256']].join('\n')
  const scope = `${day}/${input.region}/${input.service}/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n')
  const kDate = hmac(`AWS4${input.secretAccessKey}`, day)
  const kSigning = hmac(hmac(hmac(kDate, input.region), input.service), 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(toSign).digest('hex')
  return `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
}

type Result = { status: number; body: Buffer }

async function request(cfg: R2Config, method: 'GET' | 'PUT' | 'DELETE' | 'HEAD', key: string, body?: Uint8Array, contentType?: string): Promise<Result> {
  const url = new URL(cfg.endpoint)
  const basePath = url.pathname.replace(/\/+$/, '')
  const path = `${basePath}/${encodePath(cfg.bucket)}/${encodePath(key)}`
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': sha256(body ?? ''),
  }
  if (body) {
    headers['content-length'] = String(body.length)
    if (contentType) headers['content-type'] = contentType
  }
  headers.authorization = signV4({ method, path, headers: { ...headers }, accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, region: 'auto', service: 's3' })
  const lib = url.protocol === 'http:' ? http : https
  return new Promise((resolve, reject) => {
    const req = lib.request({ method, hostname: url.hostname, port: url.port || undefined, path, headers, timeout: 20_000 }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new R2Error('R2 did not answer in time.', 504)))
    req.on('error', (e) => reject(e instanceof R2Error ? e : new R2Error(`Could not reach R2: ${e.message}`, 502)))
    if (body) req.write(body)
    req.end()
  })
}

/** R2's XML error code, e.g. "AccessDenied" or "NoSuchBucket" (never contains a secret). */
const errorCode = (r: Result) => /<Code>([^<]+)<\/Code>/.exec(r.body.toString('utf8'))?.[1] ?? `HTTP ${r.status}`

export async function r2Put(cfg: R2Config, key: string, bytes: Uint8Array, contentType: string) {
  const r = await request(cfg, 'PUT', key, bytes, contentType)
  if (r.status !== 200) throw new R2Error(`R2 refused the upload: ${errorCode(r)}`, r.status)
}

/** The object's bytes, or null if there is no such object. */
export async function r2Get(cfg: R2Config, key: string): Promise<Buffer | null> {
  const r = await request(cfg, 'GET', key)
  if (r.status === 404) return null
  if (r.status !== 200) throw new R2Error(`R2 refused the download: ${errorCode(r)}`, r.status)
  return r.body
}

export async function r2Exists(cfg: R2Config, key: string): Promise<boolean> {
  const r = await request(cfg, 'HEAD', key)
  if (r.status === 404) return false
  if (r.status !== 200) throw new R2Error(`R2 refused the check: HTTP ${r.status}`, r.status)
  return true
}

/** Deleting something that is not there is fine (S3 answers 204 either way). */
export async function r2Delete(cfg: R2Config, key: string) {
  const r = await request(cfg, 'DELETE', key)
  if (r.status !== 204 && r.status !== 200 && r.status !== 404) throw new R2Error(`R2 refused the delete: ${errorCode(r)}`, r.status)
}
