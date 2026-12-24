/**
 * Screenshots of every EyeReport page, on a computer and on a phone, for design reviews. Uses the content from
 * scripts/preview-seed.mjs (a LOCAL database) and the current build (`npx next build` first).
 *
 *   DATABASE_URL=mysql://u:p@127.0.0.1:3307/preview STORAGE_DIR=.preview-storage node scripts/preview-shots.mjs preview-shots/after
 */
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const OUT = path.resolve(process.argv[2] || 'preview-shots/current')
const PORT = Number(process.env.PREVIEW_PORT ?? 3200)
const BASE = `http://localhost:${PORT}`
const STORAGE = path.resolve(process.env.STORAGE_DIR || '.preview-storage')
if (!/@(127\.0\.0\.1|localhost)(:\d+)?\//.test(process.env.DATABASE_URL ?? '')) {
  console.error('preview-shots: DATABASE_URL must be a local database.')
  process.exit(1)
}
const { citizenToken, staffToken } = JSON.parse(readFileSync(path.join(STORAGE, 'preview-sessions.json'), 'utf8'))

const PAGES = [
  // [file name, path, who is signed in]
  ['01-home', '/', null],
  ['02-feed', '/feed', null],
  ['03-report-public', '/r/ER-7K4P2Q', null],
  ['04-map', '/map', null],
  ['05-councils', '/councils', null],
  ['06-councils-state', '/councils/lagos', null],
  ['07-council', '/councils/lagos/surulere', null],
  ['08-rankings', '/rankings', null],
  ['09-projects', '/projects', null],
  ['10-project', '/projects/PJ-4K8M2Q', null],
  ['11-join', '/join', null],
  ['12-login', '/login', null],
  ['13-terms', '/terms', null],
  ['14-dashboard', '/dashboard', 'citizen'],
  ['15-new-report', '/new', 'citizen'],
  ['16-my-report', '/reports/ER-R4J7DE', 'citizen'],
  ['17-rate-council', '/councils/lagos/surulere/rate', 'citizen'],
  ['18-new-project', '/projects/new', 'citizen'],
  ['19-project-update', '/projects/PJ-4K8M2Q/update', 'citizen'],
  ['20-staff-login', '/admin/login', null],
  ['21-staff-queue', '/admin', 'staff'],
  ['22-staff-report', '/admin/reports/ER-7K4P2Q', 'staff'],
  ['23-staff-projects', '/admin/projects', 'staff'],
  ['24-staff-project', '/admin/projects/PJ-8D2K4F', 'staff'],
  ['25-staff-ratings', '/admin/ratings', 'staff'],
  ['26-staff-councils', '/admin/councils', 'staff'],
  ['27-staff-council', '/admin/councils/lagos/surulere', 'staff'],
  ['28-staff-import', '/admin/councils/import', 'staff'],
  ['29-staff-users', '/admin/users', 'staff'],
  ['30-staff-settings', '/admin/settings', 'staff'],
  ['31-staff-audit', '/admin/audit', 'staff'],
  ['32-staff-account', '/admin/account', 'staff'],
]
const only = process.env.PREVIEW_ONLY?.split(',')

const app = spawn('npx', ['next', 'start', '-p', String(PORT)], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
  env: { ...process.env, SITE_URL: BASE, STORAGE_DIR: STORAGE, MAIL_OUTBOX_DIR: path.join(STORAGE, 'mail'), IP_HASH_SECRET: process.env.IP_HASH_SECRET || 'preview-preview-preview-preview-1234', EYE_TV_URL: 'https://webtv.eyemedia.ng' },
})
app.stderr.on('data', (d) => process.env.PREVIEW_DEBUG && process.stderr.write(d))
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(`${BASE}/api/health`)).ok) break
  } catch {}
  await new Promise((r) => setTimeout(r, 500))
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const VIEWS = { desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }
let n = 0
try {
  for (const [view, opts] of Object.entries(VIEWS)) {
    mkdirSync(path.join(OUT, view), { recursive: true })
    for (const [name, url, who] of PAGES) {
      if (only && !only.includes(name)) continue
      const ctx = await browser.newContext({ ...opts, colorScheme: process.env.PREVIEW_SCHEME || 'light' })
      const cookies = []
      if (who === 'citizen') cookies.push({ name: 'eye_citizen', value: citizenToken, url: BASE })
      if (who === 'staff') cookies.push({ name: 'eye_staff', value: staffToken, url: BASE })
      if (cookies.length) await ctx.addCookies(cookies)
      const page = await ctx.newPage()
      const res = await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' }).catch(() => null)
      // Grow the window to the whole page first, so maps and lazy photos draw at their real size.
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      if (who !== 'staff' && height > opts.viewport.height) await page.setViewportSize({ width: opts.viewport.width, height })
      await page.waitForLoadState('networkidle').catch(() => null)
      await page.waitForTimeout(name === '04-map' || name === '07-council' ? 2500 : 400)
      await page.screenshot({ path: path.join(OUT, view, `${name}.png`), fullPage: true })
      if (!res || res.status() >= 400) console.log(`  ${view} ${name}: HTTP ${res?.status()}`)
      n++
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  try {
    process.kill(-app.pid, 'SIGTERM')
  } catch {}
}
console.log(`${n} screenshots in ${OUT}`)
