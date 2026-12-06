/**
 * Security check of a running Eye TV site from the outside (Phase C4). Read-only: it never signs in, and the only
 * POSTs it sends are deliberately refused ones (wrong origin, no signature). Safe against staging and production.
 *
 *   node scripts/security-check.mjs --url https://webtv.eyemedia.ng
 *   node scripts/security-check.mjs --url https://eyetv.paxofi.com --production   (expects search engines allowed)
 *
 * Exits with 1 if any check fails.
 */
import { parseArgs } from 'node:util'

const { values: o } = parseArgs({
  options: { url: { type: 'string', default: 'http://localhost:3000' }, production: { type: 'boolean', default: false } },
})
const base = o.url.replace(/\/$/, '')
const https = base.startsWith('https://')
const results = []
const check = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail })
const get = (path, init = {}) => fetch(base + path, { redirect: 'manual', ...init, headers: { 'user-agent': 'eyetv-security-check', ...init.headers } })
const ok2xx = (s) => s >= 200 && s < 300

// --- Transport ---------------------------------------------------------------------------------------------
if (https) {
  const plain = await fetch(base.replace('https://', 'http://') + '/tv', { redirect: 'manual' }).catch(() => null)
  check('plain HTTP redirects to HTTPS', plain && [301, 302, 307, 308].includes(plain.status) && plain.headers.get('location')?.startsWith('https://'), plain ? `${plain.status} → ${plain.headers.get('location')}` : 'no answer')
}

// --- Headers on a public page ------------------------------------------------------------------------------
const page = await get('/tv')
const h = page.headers
const csp = h.get('content-security-policy') ?? ''
check('public page answers 200', page.status === 200, String(page.status))
check('Content-Security-Policy with a per-request nonce', /script-src[^;]*'nonce-[A-Za-z0-9+/=]+'/.test(csp))
check('CSP allows no eval and no inline script without nonce', !/script-src[^;]*'unsafe-(eval|inline)'/.test(csp))
check('CSP blocks framing and plugins', csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'"))
check('X-Frame-Options DENY', h.get('x-frame-options') === 'DENY')
check('X-Content-Type-Options nosniff', h.get('x-content-type-options') === 'nosniff')
check('Referrer-Policy set', Boolean(h.get('referrer-policy')))
check('Permissions-Policy set', Boolean(h.get('permissions-policy')))
check('no X-Powered-By header', !h.get('x-powered-by'), h.get('x-powered-by') ?? '')
if (https) check('HSTS (Strict-Transport-Security) on', /max-age=\d{7,}/.test(h.get('strict-transport-security') ?? ''), h.get('strict-transport-security') ?? 'missing')
const page2 = await get('/tv')
const nonce = (v) => v?.match(/'nonce-([^']+)'/)?.[1]
check('the nonce changes on every response', nonce(csp) && nonce(csp) !== nonce(page2.headers.get('content-security-policy')))
await page.arrayBuffer()
await page2.arrayBuffer()

// --- Search engines -----------------------------------------------------------------------------------------
const robots = await (await get('/robots.txt')).text()
if (o.production) {
  check('robots.txt allows the site and hides /admin', /Allow: \//.test(robots) && /Disallow: \/admin/.test(robots))
} else {
  check('staging: robots.txt disallows everything', /Disallow: \/\s*$/m.test(robots))
  check('staging: X-Robots-Tag noindex', (h.get('x-robots-tag') ?? '').includes('noindex'))
}

// --- Staff area ---------------------------------------------------------------------------------------------
const admin = await get('/admin/videos')
check('signed-out visitors are sent to the login page', [302, 303, 307, 308].includes(admin.status) && (admin.headers.get('location') ?? '').includes('/admin/login'), `${admin.status} ${admin.headers.get('location') ?? ''}`)
const login = await get('/admin/login')
check('login page is never cached', (login.headers.get('cache-control') ?? '').includes('no-store'))
check('login page is never indexed', (login.headers.get('x-robots-tag') ?? '').includes('noindex'))
check('no session cookie before signing in', !(login.headers.get('set-cookie') ?? '').includes('eye_session'))
await login.arrayBuffer()
const evilNext = await get('/admin/login?next=//evil.example/x')
const evilBody = await evilNext.text()
check('login page does not carry a foreign redirect target', !evilBody.includes('evil.example') || !/name="next" value="\/\/evil/.test(evilBody))

// --- Files that must never be served ------------------------------------------------------------------------
for (const path of ['/.env', '/server/.env', '/.git/config', '/.git/HEAD', '/package.json', '/app.js', '/stderr.log', '/server/server.js', '/drizzle/0000_init.sql', '/server/scripts/migrate.cjs', '/.htaccess', '/tmp/restart.txt']) {
  const r = await get(path)
  const body = await r.text()
  const leaked = r.status === 200 && !body.includes('<html')
  check(`not served: ${path}`, !leaked, String(r.status))
}

// --- APIs refuse what they should -----------------------------------------------------------------------------
const json = { 'content-type': 'application/json' }
let r = await get('/api/uploads', { method: 'POST', headers: { ...json, origin: 'https://evil.example' }, body: '{}' })
check('uploads: other sites are refused', r.status === 403, String(r.status))
r = await get('/api/uploads', { method: 'POST', headers: { ...json, origin: base }, body: JSON.stringify({ purpose: 'staff', name: 'x.mp4', size: 1000 }) })
check('uploads: signed-out visitors are refused', r.status === 403 || r.status === 401, String(r.status))
check('uploads: no cross-site access header', !r.headers.get('access-control-allow-origin'))
r = await get('/api/channel/beat', { method: 'POST', headers: { ...json, origin: 'https://evil.example' }, body: '{"sid":"abcdefgh","key":"off"}' })
check('viewing beat: other sites are refused', r.status === 403, String(r.status))
r = await get('/api/webhooks/mux', { method: 'POST', headers: { ...json, 'mux-signature': 't=1,v1=00' }, body: '{"type":"video.asset.ready","data":{}}' })
check('Mux webhook: forged signature is refused', !ok2xx(r.status), String(r.status))
r = await get('/api/integrations/eye-report', { method: 'POST', headers: { ...json, 'x-eyereport-signature': 't=1,v1=00' }, body: '{}' })
check('EyeReport hand-off: forged signature is refused', !ok2xx(r.status), String(r.status))
r = await get('/api/channel/now', { method: 'DELETE' })
check('channel API refuses other methods', r.status === 405, String(r.status))

// --- Input is never reflected as markup; errors do not leak internals ---------------------------------------
const probe = '<script>alert("eyetv-xss")</script>'
const archive = await (await get('/tv/archive?q=' + encodeURIComponent(probe))).text()
check('search terms are escaped, not run', !archive.includes(probe))
const missing = await get('/tv/this-page-does-not-exist-' + Date.now())
const missingBody = await missing.text()
check('unknown pages answer 404', missing.status === 404, String(missing.status))
check('error pages show no stack traces or server paths', !/node_modules|\/home\/|at [A-Za-z.]+ \(|ER_[A-Z_]+/.test(missingBody))
const health = await (await get('/api/health')).text()
check('health check reveals nothing beyond its status', /^\{"status":"(ok|degraded)"\}$/.test(health), health.slice(0, 80))

// --- Report --------------------------------------------------------------------------------------------------
const failed = results.filter((x) => !x.ok)
for (const x of results) console.log(`${x.ok ? 'PASS' : 'FAIL'} ${x.name}${x.detail && !x.ok ? `  (${x.detail})` : ''}`)
console.log(`\n${base}: ${results.length - failed.length} passed, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
