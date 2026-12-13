/**
 * A stand-in for Eye TV's EyeReport endpoint, used only by the EyeReport end-to-end check. Like Eye TV it checks the
 * X-EyeReport-Signature, refuses any field outside the agreed contract (strict), and treats a repeated externalId as
 * a duplicate. It can also send Eye TV's signed decision callbacks back to the app.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

const ALLOWED = new Set(['externalId', 'title', 'description', 'category', 'location', 'videoUrl'])

function verify(raw, header, secret) {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((p) => [p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1).trim()]))
  const expected = createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest()
  const given = Buffer.from(parts.v1 ?? '', 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected) && Math.abs(Date.now() / 1000 - Number(parts.t)) <= 300
}

/** The same rules as Eye TV's src/lib/eye-report-schema.ts. Returns the problems, or [] when it would be accepted. */
export function contractProblems(body) {
  const p = []
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['(body)']
  for (const k of Object.keys(body)) if (!ALLOWED.has(k)) p.push(`unexpected field ${k}`)
  const str = (k, min, max, re, optional) => {
    const v = body[k]
    if (v === undefined && optional) return
    if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max || (re && !re.test(v.trim()))) p.push(k)
  }
  str('externalId', 1, 100, /^[A-Za-z0-9._:-]+$/)
  str('title', 3, 200)
  str('description', 0, 4000, null, true)
  str('category', 1, 80, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, true)
  str('location', 0, 160, null, true)
  str('videoUrl', 1, 2000, /^https:\/\/[^\s]+$/i)
  return p
}

export function startMockEyeTv({ port, secret, callbackUrl }) {
  const received = []
  const byExternal = new Map()
  const queue = [] // statuses to answer with next, e.g. [503]
  const self = `http://localhost:${port}`

  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (req.method !== 'POST' || req.url !== '/api/integrations/eye-report') return send(404, { error: 'Not found' })
      const signed = verify(raw, req.headers['x-eyereport-signature'], secret)
      const entry = { at: Date.now(), signed, raw }
      received.push(entry)
      if (!signed) return send(401, { error: 'Invalid signature.' })
      let body
      try {
        body = JSON.parse(raw)
      } catch {
        return send(400, { error: 'Body must be JSON.' })
      }
      entry.body = body
      const problems = contractProblems(body)
      if (problems.length) return send(400, { error: 'Invalid payload.', issues: problems })
      const forced = queue.shift()
      if (forced) return send(forced, { error: `Forced ${forced}` })
      const existing = byExternal.get(body.externalId)
      if (existing) return send(200, { id: existing.id, status: 'pending', duplicate: true })
      const id = randomBytes(8).toString('hex')
      byExternal.set(body.externalId, { id, body })
      entry.accepted = id
      return send(201, { id, status: 'pending', duplicate: false })
    })
  })

  /** Sends one decision callback, signed (or wrongly signed with `badSignature`). Returns the app's HTTP status. */
  async function callback(event, externalId, { occurredAt = new Date().toISOString(), eyeTvUrl, badSignature = false, extra = {} } = {}) {
    const v = byExternal.get(externalId)
    const body = JSON.stringify({ event, externalId, videoId: v?.id ?? 'unknown', eyeTvUrl: event === 'video.published' ? eyeTvUrl : null, occurredAt, ...extra })
    const t = Math.floor(Date.now() / 1000)
    const v1 = createHmac('sha256', badSignature ? 'wrong'.repeat(10) : secret).update(`${t}.${body}`).digest('hex')
    const r = await fetch(callbackUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EyeTV-Signature': `t=${t},v1=${v1}` }, body })
    return r.status
  }

  return new Promise((resolve) => server.listen(port, () => resolve({ url: self, received, byExternal, queue, callback, close: () => server.close() })))
}
