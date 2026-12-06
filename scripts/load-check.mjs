/**
 * Load check for the public site (Phase C3). Plain Node 22, no dependencies.
 *
 *   node scripts/load-check.mjs --url http://localhost:3000 --concurrency 50 --seconds 20
 *   node scripts/load-check.mjs --url https://webtv.eyemedia.ng --concurrency 10 --seconds 15 --paths /tv,/api/channel/now
 *
 * Each virtual viewer requests the paths in turn, as fast as the server answers. Reports, per path, requests per
 * second, response times (median, 95th and 99th percentile), errors and status codes. With --db-url (local test
 * databases only) it also reports database queries per request, from MySQL's global "Questions" counter.
 *
 * The special path "beat" sends the channel player's viewing beat (POST /api/channel/beat) with a random tab id,
 * for the item on air (it answers 409 when the channel is off air, which is counted as a success here).
 *
 * Be gentle with shared hosting: start with low concurrency against staging, and never run it against production
 * at a busy time.
 */
import { parseArgs } from 'node:util'

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    concurrency: { type: 'string', default: '20' },
    seconds: { type: 'string', default: '15' },
    paths: { type: 'string', default: '/tv,/tv/channel,/tv/schedule,/tv/archive,/tv/live,/api/channel/now' },
    'db-url': { type: 'string' },
    'max-p95': { type: 'string' },
    json: { type: 'boolean', default: false },
  },
})

const base = o.url.replace(/\/$/, '')
const paths = o.paths.split(',').map((p) => p.trim()).filter(Boolean)
const concurrency = Math.max(1, Number(o.concurrency))
const durationMs = Math.max(1, Number(o.seconds)) * 1000

async function questions() {
  if (!o['db-url']) return null
  const mysql = await import('mysql2/promise')
  const c = await mysql.createConnection(o['db-url'])
  const [rows] = await c.query("SHOW GLOBAL STATUS LIKE 'Questions'")
  await c.end()
  return Number(rows[0].Value)
}

let onAirKey = null
async function refreshKey() {
  try {
    onAirKey = (await (await fetch(base + '/api/channel/now')).json()).key
  } catch {
    onAirKey = 'off'
  }
}
function request(path) {
  if (path !== 'beat') return fetch(base + path, { redirect: 'manual', headers: { 'user-agent': 'eyetv-load-check' } })
  return fetch(base + '/api/channel/beat', {
    method: 'POST',
    headers: { 'user-agent': 'eyetv-load-check', origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({ sid: `load-${crypto.randomUUID()}`, key: onAirKey }),
  })
}
// 429 on beats is the per-address limit (600 a minute) doing its job: every request here comes from one address.
const okStatus = (path, status) => (path === 'beat' ? [204, 409, 429].includes(status) : status < 500)

const stats = new Map(paths.map((p) => [p, { times: [], errors: 0, codes: {} }]))

async function viewer(offset, until) {
  let i = offset
  while (Date.now() < until) {
    const path = paths[i++ % paths.length]
    const s = stats.get(path)
    const t0 = performance.now()
    try {
      const res = await request(path)
      await res.arrayBuffer()
      s.codes[res.status] = (s.codes[res.status] ?? 0) + 1
      if (!okStatus(path, res.status)) s.errors++
    } catch {
      s.errors++
      s.codes.network = (s.codes.network ?? 0) + 1
    }
    s.times.push(performance.now() - t0)
  }
}

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0)

// Warm up (first requests compile caches, open DB connections).
await refreshKey()
for (const p of paths) await request(p).then((r) => r.arrayBuffer()).catch(() => {})

const q0 = await questions()
const started = Date.now()
await Promise.all(Array.from({ length: concurrency }, (_, k) => viewer(k, started + durationMs)))
const elapsed = (Date.now() - started) / 1000
const q1 = await questions()

const report = []
let total = 0
let errors = 0
for (const [path, s] of stats) {
  const sorted = [...s.times].sort((a, b) => a - b)
  total += sorted.length
  errors += s.errors
  report.push({
    path,
    requests: sorted.length,
    rps: +(sorted.length / elapsed).toFixed(1),
    p50: Math.round(pct(sorted, 50)),
    p95: Math.round(pct(sorted, 95)),
    p99: Math.round(pct(sorted, 99)),
    errors: s.errors,
    codes: s.codes,
  })
}
const summary = {
  url: base,
  concurrency,
  seconds: +elapsed.toFixed(1),
  requests: total,
  rps: +(total / elapsed).toFixed(1),
  errors,
  dbQueriesPerRequest: q0 != null && q1 != null && total ? +((q1 - q0) / total).toFixed(2) : null,
}

if (o.json) {
  console.log(JSON.stringify({ summary, paths: report }, null, 2))
} else {
  console.log(`\n${base} — ${concurrency} viewers for ${summary.seconds}s`)
  console.log('path'.padEnd(22) + 'req'.padStart(7) + 'req/s'.padStart(8) + 'p50'.padStart(7) + 'p95'.padStart(7) + 'p99'.padStart(7) + 'err'.padStart(6) + '  status')
  for (const r of report) {
    console.log(
      r.path.padEnd(22) +
        String(r.requests).padStart(7) +
        String(r.rps).padStart(8) +
        `${r.p50}`.padStart(7) +
        `${r.p95}`.padStart(7) +
        `${r.p99}`.padStart(7) +
        String(r.errors).padStart(6) +
        '  ' +
        Object.entries(r.codes).map(([c, n]) => `${c}×${n}`).join(' '),
    )
  }
  console.log(`total ${summary.requests} requests, ${summary.rps} req/s, ${summary.errors} errors (times in ms)`)
  if (summary.dbQueriesPerRequest != null) console.log(`database: ${summary.dbQueriesPerRequest} queries per request`)
}

const maxP95 = o['max-p95'] ? Number(o['max-p95']) : null
const slow = maxP95 ? report.filter((r) => r.p95 > maxP95) : []
if (errors || slow.length) {
  if (slow.length) console.error(`p95 above ${maxP95} ms: ${slow.map((r) => r.path).join(', ')}`)
  process.exit(1)
}
