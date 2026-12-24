/**
 * EyeReport end-to-end check against a production build. Emails go to a folder (MAIL_OUTBOX_DIR), so the test
 * reads the codes from there.
 *   npm run build && npm run db:migrate && npm run test:e2e
 */
import { execFile, execFileSync, spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import mysql from 'mysql2/promise'
import { startMockMux } from './mock-mux.mjs'
import { startMockR2 } from './mock-r2.mjs'
import { startMockTurnstile } from './mock-turnstile.mjs'
import { startMockEyeTv } from './mock-eyetv.mjs'

const PORT = Number(process.env.E2E_APP_PORT ?? 3100)
const BASE = `http://localhost:${PORT}`
const OUTBOX = path.resolve('.e2e-mail')
const SHOTS = path.resolve('screenshots')
rmSync(OUTBOX, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })

// Videos go to a stand-in for Mux (D42), with a real signing key so the playback tokens are genuine.
const MUX_PORT = PORT + 1
const muxEnv = {
  MUX_API_BASE: `http://localhost:${MUX_PORT}`,
  MUX_TOKEN_ID: 'test-token',
  MUX_TOKEN_SECRET: 'test-secret',
  MUX_WEBHOOK_SECRET: 'test-webhook-secret',
  MUX_SIGNING_KEY_ID: 'test-key',
  MUX_SIGNING_KEY_PRIVATE: Buffer.from(generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })).toString('base64'),
}
const mux = await startMockMux({ port: MUX_PORT, appUrl: BASE, tokenId: muxEnv.MUX_TOKEN_ID, tokenSecret: muxEnv.MUX_TOKEN_SECRET, webhookSecret: muxEnv.MUX_WEBHOOK_SECRET })
const muxState = async () => (await fetch(`${mux.url}/__mock/state`)).json()

// Photos go to a stand-in for a private Cloudflare R2 bucket (D44).
const r2 = await startMockR2({ accessKeyId: 'r2-test-id', bucket: 'eyereport-media' })
const r2Env = { R2_ENDPOINT: r2.url, R2_ACCESS_KEY_ID: 'r2-test-id', R2_SECRET_ACCESS_KEY: 'r2-test-secret', R2_BUCKET: 'eyereport-media' }

// The bot check on the sign-in forms talks to a stand-in for Cloudflare Turnstile (D45).
const turnstile = await startMockTurnstile({ secret: 'ts-secret' })
const turnstileEnv = { TURNSTILE_SITE_KEY: 'ts-site', TURNSTILE_SECRET_KEY: 'ts-secret', TURNSTILE_VERIFY_URL: turnstile.verifyUrl, TURNSTILE_SCRIPT_URL: turnstile.scriptUrl }
/** Waits for the (instant, invisible) Turnstile answer, as a person's browser would have by the time they press the button. */
// Eye TV stand-in (D47): checks the signature and the strict contract, and sends decisions back.
const EYETV_PORT = PORT + 5
const eyeTvEnv = { EYE_REPORT_WEBHOOK_SECRET: 'f'.repeat(64), EYE_TV_URL: `http://localhost:${EYETV_PORT}`, EYETV_JOB_INTERVAL_MS: '1000', CLEANUP_JOB_INTERVAL_MS: '3000' }
const eyeTv = await startMockEyeTv({ port: EYETV_PORT, secret: eyeTvEnv.EYE_REPORT_WEBHOOK_SECRET, callbackUrl: `${BASE}/api/integrations/eye-tv` })
const waitFor = async (fn, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) if (await fn()) return true
  return false
}

const human = (p) => p.waitForFunction(() => !!document.querySelector('[data-testid=turnstile] input[name="cf-turnstile-response"]')?.value)

// Started in its own process group so the whole server stops at the end (npx alone would leave it running).
const app = spawn('npx', ['next', 'start', '-p', String(PORT)], {
  detached: true,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, ...muxEnv, ...r2Env, ...turnstileEnv, ...eyeTvEnv, SITE_URL: BASE, MAIL_OUTBOX_DIR: OUTBOX, SMTP_HOST: '', MAIL_FROM: '' },
})

let failed = 0
const check = (name, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
  if (!ok) failed++
}

const mails = () => {
  try {
    return readdirSync(OUTBOX).sort().map((f) => JSON.parse(readFileSync(path.join(OUTBOX, f), 'utf8')))
  } catch {
    return []
  }
}
const lastCodeFor = (to) => {
  const m = mails().filter((x) => x.to === to && /is your EyeReport code/.test(x.subject)).at(-1)
  return m ? /^(\d{6}) is your/.exec(m.subject)[1] : null
}

async function waitForApp() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('The app did not start in time.')
}

const run = Date.now().toString().slice(-7)
const email = `citizen${run}@example.com`
const phoneLocal = `0803${run}`
const phoneIntl = `+234 803 ${run.slice(0, 3)} ${run.slice(3)}`

let browser
try {
  await waitForApp()
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
  // A laptop-style network guess (50 km), the case that must not be treated as the exact spot.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: 6.63, longitude: 3.22, accuracy: 50_000 } })

  // Headers
  const res = await fetch(`${BASE}/`)
  check('home page answers 200', res.status === 200)
  check('content security policy is set', /script-src 'self' 'nonce-/.test(res.headers.get('content-security-policy') ?? ''))
  check('the security policy allows only Cloudflare Turnstile to be framed', /frame-src https:\/\/challenges\.cloudflare\.com[ ;]/.test(res.headers.get('content-security-policy') ?? ''))
  check('staging is hidden from search engines', /noindex/.test(res.headers.get('x-robots-tag') ?? ''))
  check('health check answers', (await fetch(`${BASE}/api/health`)).status === 200)

  // Signed out: the dashboard asks to sign in first
  await page.goto(`${BASE}/dashboard`)
  check('dashboard needs an account', page.url().startsWith(`${BASE}/login?next=%2Fdashboard`))

  // Join: problems are explained
  await page.goto(`${BASE}/join`)
  await page.fill('#name', 'A')
  await page.fill('#phone', '123')
  await page.fill('#email', 'not-an-email')
  await human(page)
  await page.click('button[type=submit]')
  await page.waitForSelector('#phone-error')
  check('join explains a wrong phone number', (await page.textContent('#phone-error')).includes('mobile number'))
  check('join requires agreeing to the terms', await page.isVisible('#terms-error'))

  // Join for real
  await page.fill('#name', 'Amaka Obi')
  await page.fill('#phone', phoneLocal)
  await page.fill('#email', email)
  await page.check('#terms')
  await page.screenshot({ path: `${SHOTS}/er-01-join-mobile.png`, fullPage: true })
  await human(page)
  await page.click('button[type=submit]')
  await page.waitForURL(/\/verify\?via=join/)
  const code = lastCodeFor(email)
  check('a 6-digit code is emailed', !!code)

  await page.fill('#code', code === '000000' ? '111111' : '000000')
  await page.click('form button[type=submit]')
  await page.waitForSelector('.alert-error')
  check('a wrong code is refused and counted', /tries left/.test(await page.textContent('.alert-error')))

  await page.fill('#code', `${code.slice(0, 3)} ${code.slice(3)}`)
  await page.click('form button[type=submit]')
  await page.waitForURL(`${BASE}/dashboard`)
  check('the right code opens the dashboard', await page.isVisible('[data-testid=no-reports]'))
  check('dashboard shows the phone number', (await page.textContent('.details')).includes(`+234 803 ${run.slice(0, 3)} ${run.slice(3)}`))
  await page.screenshot({ path: `${SHOTS}/er-02-dashboard-mobile.png`, fullPage: true })

  // A used code does not work twice
  const reuse = await (await browser.newContext()).newPage()
  await reuse.goto(`${BASE}/verify?via=login`)
  await reuse.fill('#code', code)
  await reuse.click('form button[type=submit]')
  await reuse.waitForSelector('.alert-error')
  check('a code only works in the browser that asked for it', /expired/.test(await reuse.textContent('.alert-error')))

  // Sign out, then sign in with the number written differently
  await page.click('text=Sign out')
  await page.waitForURL(`${BASE}/`)
  check('signing out ends the session', await page.isVisible('text=I have an account'))
  await page.goto(`${BASE}/login`)
  await page.fill('#phone', phoneIntl)
  await human(page)
  await page.click('button[type=submit]')
  await page.waitForURL(/\/verify\?via=login/)
  const code2 = lastCodeFor(email)
  check('sign-in code is sent to the account email', !!code2 && code2 !== code)
  await page.fill('#code', code2)
  await page.click('form button[type=submit]')
  await page.waitForURL(`${BASE}/dashboard`)
  check('signing in with the phone number works', page.url() === `${BASE}/dashboard`)

  // Unknown number: same next step, no email
  const other = await (await browser.newContext()).newPage()
  const before = mails().length
  await other.goto(`${BASE}/login`)
  await other.fill('#phone', '0909 000 0001')
  // The bot check: a missing or failed answer is refused before anything is sent, then a fresh one works.
  await human(other)
  await other.evaluate(() => document.querySelector('[data-testid=turnstile] input').remove())
  await other.click('button[type=submit]')
  await other.waitForSelector('.alert-error')
  check('a sign-in without the bot check is refused', (await other.textContent('.alert-error')).includes('security check'))
  await other.waitForTimeout(200)
  await human(other)
  await other.evaluate(() => { document.querySelector('[data-testid=turnstile] input').value = 'fail:login:0:x' })
  await other.click('button[type=submit]')
  await other.waitForFunction(() => /did not pass/.test(document.querySelector('.alert-error')?.textContent ?? ''))
  check('a failed bot check is refused and sends nothing', mails().length === before)
  await other.waitForTimeout(200)
  await human(other)
  await other.click('button[type=submit]')
  await other.waitForURL(/\/verify\?via=login/)
  check('an unknown number looks the same and sends nothing', mails().length === before)
  await other.fill('#code', '123456')
  await other.click('form button[type=submit]')
  await other.waitForSelector('.alert-error')
  check('an unknown number can never sign in', /not right/.test(await other.textContent('.alert-error')))

  // Joining again with the same email: no second account, a notice email instead
  await other.goto(`${BASE}/join`)
  await other.fill('#name', 'Someone Else')
  await other.fill('#phone', '0909 000 0002')
  await other.fill('#email', email)
  await other.check('#terms')
  await human(other)
  await other.click('button[type=submit]')
  await other.waitForURL(/\/verify\?via=join/)
  const notice = mails().at(-1)
  check('joining with a used email sends a notice, not a code', notice.to === email && notice.subject === 'Your EyeReport account')

  // ---------------- Report form ----------------
  await page.goto(`${BASE}/new`)
  await page.click('form.form-card button[type=submit]')
  await page.waitForSelector('#category-error')
  check('report form explains what is missing', (await page.textContent('#title-error')).includes('title') && (await page.isVisible('#truthful-error')))

  const groups = await page.$$eval('#category optgroup', (gs) => gs.map((g) => [g.label, g.querySelector('option')?.value]))
  check('community categories come before election ones', groups[0][0] === 'In your community' && groups[0][1] === 'emergency-accident' && groups[1][0] === 'Elections')
  await page.selectOption('#category', 'environment')
  check('an error disappears once the field is fixed', !(await page.isVisible('#category-error')) && (await page.isVisible('#title-error')))
  await page.fill('#title', 'Blocked drain flooding the street')
  await page.fill('#description', 'The drain by the school gate has been blocked for a week and the street floods every time it rains.')
  check('the local government list waits for the state', await page.isDisabled('#council'))
  await page.selectOption('#state', 'Lagos')
  const lagosCouncils = await page.$$eval('#council option', (os) => os.map((o) => o.textContent))
  check('Lagos lists its LGAs and LCDAs', lagosCouncils.includes('Surulere') && lagosCouncils.includes('Itire-Ikate LCDA (Surulere)'))
  await page.selectOption('#council', 'surulere')
  await page.fill('#area', 'Ojuelegba')
  await page.fill('#locationText', 'Ward 4 primary school, Bode Thomas Street')
  await page.click('text=Add my current location')
  await page.waitForSelector('[data-testid=location-added]')
  check('a network-guessed location is called an approximate area', (await page.textContent('[data-testid=location-added]')).includes('approximate area (within about 50 km)'))
  // A photo, as a phone would pick it (PNG here: the form turns it into a smaller JPEG before upload).
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3000
    c.height = 2000
    const g = c.getContext('2d')
    g.fillStyle = '#c8102e'
    g.fillRect(0, 0, 3000, 2000)
    g.fillStyle = '#fff'
    g.fillRect(500, 500, 1000, 600)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.setInputFiles('[data-testid=photo-input]', { name: 'street.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.waitForSelector('.photo-state:text("Added")')
  check('a photo is shrunk and uploaded', (await page.$$('input[name=photos]')).length === 1)
  const r2Keys = [...r2.objects.keys()]
  check('photos are stored in the private R2 bucket, not on the server', r2Keys.length === 1 && /^photos\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.jpg$/.test(r2Keys[0]) && !existsSync(path.resolve('.storage', r2Keys[0])))
  // Run without blocking: the R2 stand-in lives in this process. Exits 1 here (test-only settings are flagged), so read stdout either way.
  const checkSetup = await new Promise((resolve) => execFile('npx', ['tsx', 'scripts/check-setup.ts'], { env: { ...process.env, ...r2Env } }, (_e, stdout) => resolve(stdout)))
  check('the setup check tests R2 live', /OK +R2 \(live test\) +Stored, read back and deleted/.test(checkSetup) && r2.objects.size === 1)
  // A video goes straight to Mux in 5 MB pieces; a file that is too large never starts.
  const tooBig = await page.evaluate(async () => (await fetch('/api/uploads/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ size: 300 * 1024 * 1024 }) })).status)
  check('a video over 200 MB is refused', tooBig === 413)
  await page.setInputFiles('[data-testid=video-input]', { name: 'drain.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(12 * 1024 * 1024, 7) })
  await page.waitForSelector('[data-testid=video-state]:text("Added")', { timeout: 30_000 })
  const firstUpload = (await muxState()).uploads.at(-1)
  check('a video is uploaded straight to Mux in pieces', firstUpload?.received === 12 * 1024 * 1024 && firstUpload.status === 'asset_created')
  check('videos are private, basic quality and at most 1080p', JSON.stringify(firstUpload.settings.new_asset_settings.playback_policy) === '["signed"]' && firstUpload.settings.new_asset_settings.video_quality === 'basic' && firstUpload.settings.new_asset_settings.max_resolution_tier === '1080p')
  check('the video is attached to the form', (await page.$$('input[name=video]')).length === 1)
  await page.check('#truthful')
  await page.screenshot({ path: `${SHOTS}/er-03-report-form-mobile.png`, fullPage: true })
  await page.click('form.form-card button[type=submit]')
  await page.waitForURL(/\/reports\/ER-[0-9A-Z]{6}\?sent=1/)
  const reference = /\/reports\/(ER-[0-9A-Z]{6})/.exec(page.url())[1]
  check('sending a report gives a reference number', (await page.textContent('[data-testid=sent]')).includes(reference))
  check('a new report is Submitted', (await page.textContent('[data-testid=status]')).trim() === 'Submitted')
  const photoOk = await page
    .waitForFunction(() => { const img = document.querySelector('[data-testid=photos] img'); return img && img.complete && img.naturalWidth > 0 }, null, { timeout: 10_000 })
    .then(() => true, () => false)
  check('the report shows its photo', photoOk)
  const photoSize = await page.$eval('[data-testid=photos] img', (img) => Math.max(img.naturalWidth, img.naturalHeight))
  check('photos are no larger than 2048 px', photoSize === 2048)
  await page.screenshot({ path: `${SHOTS}/er-04-report-sent-mobile.png`, fullPage: true })
  const photoUrl = await page.$eval('[data-testid=photos] img', (img) => img.src)
  let ownVideo = false
  for (let i = 0; i < 15 && !ownVideo; i++) {
    await new Promise((r) => setTimeout(r, 700))
    await page.reload()
    ownVideo = !!(await page.$('[data-testid=video-player]'))
  }
  check('the reporter sees their video once Mux has prepared it', ownVideo && (await muxState()).webhooks.some((w) => w.type === 'video.asset.ready' && w.status === 204))
  const poster = await page.$eval('[data-testid=video-player] img', (img) => img.getAttribute('src'))
  const posterToken = JSON.parse(Buffer.from(/token=([^.]+)\.([^.]+)\./.exec(poster)[2], 'base64url').toString())
  check('video pictures use a short-lived signed token', posterToken.aud === 't' && posterToken.kid === 'test-key' && posterToken.exp - Date.now() / 1000 <= 6 * 3600 + 60)
  check('a forged Mux webhook is refused', (await fetch(`${BASE}/api/webhooks/mux`, { method: 'POST', headers: { 'Mux-Signature': 't=1,v1=00' }, body: '{}' })).status === 401)
  // A video longer than five minutes is deleted from Mux once it is prepared.
  await fetch(`${mux.url}/__mock/next-duration?s=400`, { method: 'POST' })
  const longId = await page.evaluate(async () => {
    const start = await (await fetch('/api/uploads/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ size: 10 }) })).json()
    await fetch(start.url, { method: 'PUT', headers: { 'Content-Range': 'bytes 0-9/10' }, body: new Uint8Array(10) })
    return start.id
  })
  let longGone = false
  for (let i = 0; i < 20 && !longGone; i++) {
    await new Promise((r) => setTimeout(r, 500))
    const st = await muxState()
    const up = st.uploads.at(-1)
    longGone = !!up.asset_id && !st.assets.some((a) => a.id === up.asset_id) && st.webhooks.length >= 2
  }
  check('a video over five minutes is deleted from Mux', longGone)
  await page.evaluate((id) => fetch(`/api/uploads/video/${id}`, { method: 'DELETE' }), longId)

  await page.goto(`${BASE}/dashboard`)
  check('the dashboard lists the report with its status', (await page.textContent('[data-testid=report-list]')).includes(reference))

  // The server removes hidden data from photos even if a phone sends it.
  const exifCheck = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 40
    c.height = 30
    c.getContext('2d').fillRect(0, 0, 40, 30)
    const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer())
    const payload = new TextEncoder().encode('Exif\0\0GPS 6.5244N 3.3792E')
    const app1 = new Uint8Array([0xff, 0xe1, 0, payload.length + 2, ...payload])
    const withExif = new Uint8Array([...jpg.slice(0, 2), ...app1, ...jpg.slice(2)])
    const up = await fetch('/api/uploads/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: withExif })
    const { id } = await up.json()
    const stored = new Uint8Array(await (await fetch(`/api/media/${id}`)).arrayBuffer())
    const text = new TextDecoder('latin1').decode(stored)
    const fake = await fetch('/api/uploads/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: '<svg onload=alert(1)>' })
    await fetch(`/api/uploads/photo/${id}`, { method: 'DELETE' })
    return { status: up.status, gps: text.includes('GPS'), fake: fake.status }
  })
  check('photo location data is removed on the server', exifCheck.status === 201 && !exifCheck.gps)
  check('a removed photo is deleted from R2', r2.objects.size === 1)
  check('files that are not photos are refused', exifCheck.fake === 415)

  // Someone else cannot see the report or its photo.
  const stranger = await (await browser.newContext()).newPage()
  const strangerRes = await stranger.goto(`${BASE}/reports/${reference}`)
  check('a signed-out visitor is sent to sign in', stranger.url().includes('/login?next='))
  const photoRes = await stranger.request.get(photoUrl)
  check('a report photo is private', photoRes.status() === 404)
  check('an unpublished report has no public page', (await stranger.goto(`${BASE}/r/${reference}`)).status() === 404)
  const strangerVideo = await stranger.request.post(`${BASE}/api/uploads/video`, { data: { size: 10 }, headers: { Origin: BASE } })
  check('only signed-in citizens can upload video', strangerVideo.status() === 401)
  void strangerRes
  const crossSite = await stranger.request.post(`${BASE}/api/uploads/photo`, { headers: { 'Content-Type': 'image/jpeg', Origin: 'https://evil.example' }, data: Buffer.from([0xff, 0xd8, 0xff]) })
  check('uploads from another site are refused', crossSite.status() === 403)

  // Cookies
  const cookies = await page.context().cookies()
  const session = cookies.find((c) => c.name.endsWith('eye_citizen'))
  check('session cookie is httpOnly and SameSite=Lax', !!session && session.httpOnly && session.sameSite === 'Lax')

  // ---------------- Staff moderation ----------------
  // The first administrator, made the way it is on cPanel (environment variables + the create-admin script).
  const adminEmail = `admin${run}@eyemedia.ng`
  const out = execFileSync('npx', ['tsx', 'scripts/create-admin.ts'], { env: { ...process.env, ADMIN_EMAIL: adminEmail, ADMIN_NAME: 'Ada Admin' }, encoding: 'utf8' })
  const oneTime = /One-time password: (\S+)/.exec(out)?.[1]
  check('the set-up script creates an administrator with a one-time password', !!oneTime)

  const citizenAtAdmin = await page.goto(`${BASE}/admin`)
  check('a citizen session does not open the staff area', page.url().includes('/admin/login') && citizenAtAdmin.ok())

  const staffCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const staff = await staffCtx.newPage()
  await staff.goto(`${BASE}/admin/login`)
  await staff.fill('#email', adminEmail)
  await staff.fill('#password', 'not-the-password')
  await human(staff)
  await staff.click('main button[type=submit]')
  await staff.waitForSelector('.alert-error')
  check('a wrong staff password is refused', (await staff.textContent('.alert-error')).includes('do not match'))
  await staff.fill('#password', oneTime)
  await staff.waitForTimeout(200) // the check starts again after the error (each answer works once)
  await human(staff)
  await staff.click('main button[type=submit]')
  await staff.waitForURL(/\/admin\/account$/)
  check('a one-time password must be replaced first', (await staff.textContent('h1')).includes('Choose your password'))
  await staff.goto(`${BASE}/admin`)
  check('the queue stays closed until then', staff.url().endsWith('/admin/account'))
  const newPassword = 'river lamp orange 2027'
  await staff.fill('#current', oneTime)
  await staff.fill('#password', newPassword)
  await staff.fill('#confirm', newPassword)
  await staff.click('main button[type=submit]')
  await staff.waitForSelector('[data-testid=password-done]')

  await staff.goto(`${BASE}/admin`)
  check('the review queue lists the new report', (await staff.textContent('[data-testid=queue]')).includes(reference))
  await staff.screenshot({ path: `${SHOTS}/er-10-staff-queue.png`, fullPage: true })
  await staff.goto(`${BASE}/admin?q=${reference}`)
  check('the queue finds a report by reference', (await staff.$$('[data-testid=queue] tbody tr')).length === 1)

  await staff.goto(`${BASE}/admin/reports/${reference}`)
  check('staff see an approximate location as an area, not a spot', (await staff.textContent('main')).includes('Approximate area only, within about 50 km'))
  const staffPhoto = await staff
    .waitForFunction(() => { const img = document.querySelector('[data-testid=photos] img'); return img && img.complete && img.naturalWidth > 0 }, null, { timeout: 10_000 })
    .then(() => true, () => false)
  check('staff can see the report photo', staffPhoto)
  check('contact details are hidden until asked for', !(await staff.$('[data-testid=contact-phone]')))
  await staff.click('#reporter button[type=submit]')
  await staff.waitForSelector('[data-testid=contact-phone]')
  check('staff can show the reporter contact details', (await staff.textContent('[data-testid=contact-phone]')).includes('+234803'))

  // Ask the reporter for more details.
  await staff.click('summary:text("Ask the reporter for more details")')
  await staff.fill('textarea[name=message]:visible', 'Which street is the drain on, and is it still blocked today?')
  await staff.click('button[data-action=request_info]')
  await staff.waitForURL(/msg=done/)
  check('asking for details changes the status', (await staff.textContent('[data-testid=status]')).trim() === 'More information needed')
  const asked = mails().filter((m) => m.to === email && m.subject.includes(reference)).at(-1)
  check('the reporter is emailed the editor\'s question', !!asked && asked.text.includes('Which street is the drain on'))
  await staff.screenshot({ path: `${SHOTS}/er-11-staff-report.png`, fullPage: true })

  // A second tab acting on the old status is refused.
  const stale = await staffCtx.newPage()
  await stale.goto(`${BASE}/admin/reports/${reference}`)
  await staff.reload()

  // The reporter sees the question and replies.
  await page.goto(`${BASE}/reports/${reference}`)
  check('the reporter sees the editor\'s message', (await page.textContent('[data-testid=messages]')).includes('Which street'))
  await page.fill('#reply-text', 'Bode Thomas Street, by the school gate. Still blocked this morning.')
  await page.click('#reply button[type=submit]')
  await page.waitForSelector('[data-testid=reply-notice]')
  check('the reply puts the report back under review', (await page.textContent('[data-testid=status]')).trim() === 'Under review')

  // Internal note, then approve. The stale tab (still showing "More information needed") is refused.
  await stale.click('button[data-action=approve]').catch(() => {})
  await staff.goto(`${BASE}/admin/reports/${reference}`)
  check('staff see the reporter\'s reply', (await staff.textContent('[data-testid=thread]')).includes('Bode Thomas Street'))
  check('a stale screen cannot overwrite a newer status', (await staff.textContent('[data-testid=status]')).trim() === 'Under review')
  await staff.fill('#note', 'Checked with a neighbour on the phone.')
  await staff.click('form:has(#note) button[type=submit]')
  await staff.waitForSelector('[data-testid=notice]')
  await staff.click('button[data-action=approve]')
  await staff.waitForURL(/msg=done/)
  check('a report can be approved', (await staff.textContent('[data-testid=status]')).trim() === 'Approved')

  // A moderator approves but cannot publish.
  await staff.goto(`${BASE}/admin/users`)
  const modEmail = `mod${run}@eyemedia.ng`
  await staff.fill('#name', 'Mo Moderator')
  await staff.fill('#staff-email', modEmail)
  await staff.selectOption('#role', 'moderator')
  await staff.click('.panel button[type=submit]')
  await staff.waitForSelector('[data-testid=temp-password]')
  const modPassword = (await staff.textContent('[data-testid=temp-password] .temp-password')).trim()
  check('an admin can add a moderator', /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(modPassword))
  const mod = await (await browser.newContext()).newPage()
  await mod.goto(`${BASE}/admin/login`)
  await mod.fill('#email', modEmail)
  await mod.fill('#password', modPassword)
  await human(mod)
  await mod.click('main button[type=submit]')
  await mod.waitForURL(/\/admin\/account$/)
  await mod.fill('#current', modPassword)
  await mod.fill('#password', 'blue kettle sunrise 99')
  await mod.fill('#confirm', 'blue kettle sunrise 99')
  await mod.click('main button[type=submit]')
  await mod.waitForSelector('[data-testid=password-done]')
  await mod.goto(`${BASE}/admin/reports/${reference}`)
  check('a moderator is not offered Publish', !(await mod.$('button[data-action=publish]')))
  await mod.goto(`${BASE}/admin/users`)
  check('a moderator cannot open staff accounts', mod.url().includes('/admin?denied=1'))

  // The editor publishes; the reporter sees it and is emailed.
  await staff.goto(`${BASE}/admin/reports/${reference}`)
  check('staff see the local government', (await staff.textContent('[data-testid=staff-council]')).includes('Surulere LGA, Lagos'))
  eyeTv.queue.push(422) // Eye TV refuses the first hand-off, to test "Send again" below
  await staff.click('button[data-action=publish]')
  await staff.waitForURL(/msg=done/)
  check('an admin can publish', (await staff.textContent('[data-testid=status]')).trim() === 'Published')
  check('the reporter is emailed when it is published', mails().some((m) => m.to === email && m.text.includes('now published')))
  await page.goto(`${BASE}/reports/${reference}`)
  check('the reporter sees Published', (await page.textContent('[data-testid=status]')).trim() === 'Published')
  check('internal notes never reach the reporter', !(await page.textContent('main')).includes('neighbour'))
  check('the reporter is shown the public page', !!(await page.$(`a[href="/r/${reference}"]`)))

  // The public sees it: its own page, the feed, the council page and the map. Never contact details or the address.
  const visitor = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  const pub = await visitor.goto(`${BASE}/r/${reference}`)
  const pubText = await visitor.textContent('main')
  check('a published report has a public page', pub.status() === 200 && pubText.includes('Blocked drain flooding the street') && pubText.includes('Ojuelegba, Surulere, Lagos'))
  check('the public page hides the reporter and the street address', !pubText.includes(email) && !pubText.includes('Ward 4 primary school') && pubText.includes('EyeReport citizen'))
  check('photos of a published report are public', (await visitor.request.get(photoUrl)).status() === 200)
  check('the video of a published report is public', !!(await visitor.$('[data-testid=video-player]')))

  // Eye TV hand-off (D47): publishing sends the video to the Eye TV editors, with only the agreed public fields.
  const eyeTvStatus = async () => {
    await staff.goto(`${BASE}/admin/reports/${reference}`)
    return staff.getAttribute('[data-testid=eyetv-status]', 'data-status').catch(() => null)
  }
  const refused = await waitFor(async () => (await eyeTvStatus()) === 'failed')
  check('a refused hand-off stops and shows staff why', refused && (await staff.textContent('[data-testid=eyetv-error]')).includes('could not use the video link'))
  await staff.click('button[data-action=eyetv]')
  await staff.waitForURL(/msg=eyetv_requeued/)
  const handedOver = await waitFor(() => eyeTv.received.some((r) => r.accepted))
  const sent = eyeTv.received.find((r) => r.accepted)
  check('publishing sends the video to Eye TV, signed', handedOver && sent.signed)
  check('Eye TV gets only the agreed fields', !!sent && JSON.stringify(Object.keys(sent.body).sort()) === JSON.stringify(['category', 'description', 'externalId', 'location', 'title', 'videoUrl']))
  check('the hand-off uses the reference, public place and mapped category', sent?.body.externalId === reference && sent.body.location === 'Ojuelegba, Surulere, Lagos' && sent.body.category === 'environment-sanitation' && sent.body.title === 'Blocked drain flooding the street')
  check('nothing about the reporter or the street address goes to Eye TV', !!sent && !sent.raw.includes(email) && !sent.raw.includes('Ward 4') && !sent.raw.includes(phoneLocal) && !sent.raw.includes('Bode Thomas'))
  const mstate = await muxState()
  const handAsset = mstate.assets.find((a) => sent?.body.videoUrl.includes(`/${a.playback_ids[0].id}/`))
  const urlToken = sent ? JSON.parse(Buffer.from(new URL(sent.body.videoUrl).searchParams.get('token').split('.')[1], 'base64url')) : {}
  check('the video link is a signed MP4 that expires', !!handAsset && /^https:\/\/stream\.mux\.com\/[0-9a-f]+\/highest\.mp4\?token=/.test(sent.body.videoUrl) && urlToken.aud === 'v' && urlToken.exp - Date.now() / 1000 <= 12 * 3600 + 60)
  check('Mux makes an MP4 copy of that one video only', mstate.renditionRequests.length === 1 && mstate.renditionRequests[0] === handAsset?.id)
  await staff.goto(`${BASE}/admin/reports/${reference}`)
  check('staff see it is with the Eye TV editors', (await staff.getAttribute('[data-testid=eyetv-status]', 'data-status')) === 'sent' && !(await staff.$('button[data-action=eyetv]')))
  check('Eye TV decisions need a valid signature', (await eyeTv.callback('video.published', reference, { badSignature: true })) === 401)
  const liveUrl = `https://localhost:${EYETV_PORT}/tv/blocked-drain-ab12c`
  const t0 = Date.now()
  check('Eye TV can say the video is live', (await eyeTv.callback('video.published', reference, { eyeTvUrl: liveUrl, occurredAt: new Date(t0).toISOString() })) === 204)
  check('a late, older decision is ignored', (await eyeTv.callback('video.rejected', reference, { occurredAt: new Date(t0 - 60_000).toISOString() })) === 204)
  check('unknown events are acknowledged', (await eyeTv.callback('video.approved', reference, { occurredAt: new Date(t0 - 30_000).toISOString() })) === 204)
  await visitor.goto(`${BASE}/r/${reference}`)
  check('the public page links to the video on Eye TV', (await visitor.getAttribute('[data-testid=eyetv-link] a', 'href')) === liveUrl)
  await page.goto(`${BASE}/reports/${reference}`)
  check('the reporter is told their video is on Eye TV', (await page.getAttribute('[data-testid=eyetv-link] a', 'href')) === liveUrl)
  await staff.goto(`${BASE}/admin/reports/${reference}`)
  check('staff see it is live on Eye TV', (await staff.getAttribute('[data-testid=eyetv-status]', 'data-status')) === 'published')
  await eyeTv.callback('video.published', reference, { eyeTvUrl: 'https://evil.example/tv/x', occurredAt: new Date(t0 + 1000).toISOString() })
  await visitor.goto(`${BASE}/r/${reference}`)
  check('a link to another site is never shown', !(await visitor.$('[data-testid=eyetv-link]')))
  await eyeTv.callback('video.unpublished', reference, { occurredAt: new Date(t0 + 2000).toISOString() })
  await visitor.goto(`${BASE}/r/${reference}`)
  check('the Eye TV link goes when Eye TV takes the video down', !(await visitor.$('[data-testid=eyetv-link]')))
  check('only one hand-off is sent for a report', eyeTv.received.filter((r) => r.accepted).length === 1)
  const setupRun = (env) => new Promise((resolve) => execFile('npx', ['tsx', 'scripts/check-setup.ts'], { env: { ...process.env, ...muxEnv, ...env } }, (_e, stdout) => resolve(stdout)))
  const goodSetup = await setupRun({ EYE_REPORT_WEBHOOK_SECRET: eyeTvEnv.EYE_REPORT_WEBHOOK_SECRET, EYE_TV_URL: eyeTvEnv.EYE_TV_URL })
  const badSetup = await setupRun({ EYE_REPORT_WEBHOOK_SECRET: 'e'.repeat(64), EYE_TV_URL: eyeTvEnv.EYE_TV_URL })
  check('the setup check tests the Eye TV secret live', /OK +Eye TV \(live test\) +Eye TV at/.test(goodSetup) && /WRONG +Eye TV \(live test\) +Eye TV refused the signature/.test(badSetup))
  check('the live test creates no video on Eye TV', eyeTv.byExternal.size === 1)
  await visitor.goto(`${BASE}/feed?state=lagos`)
  check('the feed lists it', !!(await visitor.$(`[data-testid=feed] a[href="/r/${reference}"]`)))
  await visitor.goto(`${BASE}/councils/lagos/surulere`)
  check('the council page lists it', (await visitor.textContent('[data-testid=council-name]')) === 'Surulere' && !!(await visitor.$(`[data-testid=feed] a[href="/r/${reference}"]`)))
  check('an LGA page names its LCDAs', (await visitor.textContent('main')).includes('Itire-Ikate'))
  await visitor.goto(`${BASE}/councils/lagos/itire-ikate`)
  check('an LCDA page links back to its LGA', !!(await visitor.$('a[href="/councils/lagos/surulere"]')))
  await visitor.goto(`${BASE}/councils`)
  check('the directory lists every state and the FCT', (await visitor.$$('[data-testid=states] li')).length === 37)
  await visitor.goto(`${BASE}/councils/kano`)
  check('a state lists its LGAs', (await visitor.$$('[data-testid=councils] > li')).length === 44)
  check('an unknown council is not found', (await visitor.goto(`${BASE}/councils/lagos/atlantis`)).status() === 404)
  await visitor.goto(`${BASE}/map`)
  check('the map page loads', !!(await visitor.$('[data-testid=report-map], .field-hint')))
  const csp = (await visitor.goto(`${BASE}/map`)).headers()['content-security-policy']
  check('the map tiles are allowed and nothing else is', csp.includes('connect-src \'self\' https://tiles.openfreemap.org'))
  await visitor.screenshot({ path: path.join(SHOTS, 'map-mobile.png') })

  // Council ratings (D39): off until an administrator switches them on; preview shows them to staff only.
  const setRatings = async (mode, threshold = 1) => {
    await staff.goto(`${BASE}/admin/settings`)
    await staff.check(`input[name=ratingsMode][value=${mode}]`)
    await staff.fill('#ratingThreshold', String(threshold))
    await staff.click('[data-testid=ratings-settings] button[type=submit]')
    await staff.waitForSelector('[data-testid=notice]')
  }
  const rateUrl = `${BASE}/councils/lagos/surulere/rate`
  await setRatings('off')
  check('with ratings off, nobody can rate or see rankings', (await visitor.goto(`${BASE}/rankings`)).status() === 404 && (await page.goto(rateUrl)).status() === 404)
  check('with ratings off, the council page has no rating', !(await visitor.goto(`${BASE}/councils/lagos/surulere`), await visitor.$('[data-testid=council-rating]')))
  await setRatings('preview')
  check('in preview, staff see the rankings', (await staff.goto(`${BASE}/rankings`)).status() === 200 && (await staff.textContent('main')).includes('only staff can see this'))
  check('in preview, the public does not', (await visitor.goto(`${BASE}/rankings`)).status() === 404 && (await page.goto(rateUrl)).status() === 404)
  check('a moderator cannot change settings', (await mod.goto(`${BASE}/admin/settings`), mod.url().includes('/admin?denied=1')))
  await setRatings('public')
  await visitor.goto(`${BASE}/councils/lagos/surulere`)
  check('when public, the council page shows the rating and the menu shows Rankings', !!(await visitor.$('[data-testid=council-rating]')) && !!(await visitor.$('nav.primary a[href="/rankings"]')))

  await page.goto(rateUrl)
  await page.check('input[name=infrastructure][value="2"]')
  await page.check('input[name=water][value="1"]')
  await page.click('[data-testid=rate-submit]')
  await page.waitForSelector('[data-testid=rate-error]')
  check('a rating needs at least three areas', (await page.textContent('[data-testid=rate-error]')).includes('at least 3'))
  const ratingComment = `Drains on Ojuelegba road cleared at last ${run}`
  await page.check('input[name=health][value="4"]')
  await page.check('input[name=governance][value="3"]')
  await page.fill('#comment', ratingComment)
  await page.screenshot({ path: `${SHOTS}/er-rate-mobile.png`, fullPage: true })
  await page.click('[data-testid=rate-submit]')
  await page.waitForURL(/\/councils\/lagos\/surulere\?msg=rated$/)
  const firstCount = await page.textContent('[data-testid=rating-count]')
  check('a citizen can rate their local government', !!(await page.$('[data-testid=rating-overall]')) && /from \d+/.test(firstCount))
  await page.goto(rateUrl)
  check('rating again starts from their rating', (await page.isChecked('input[name=health][value="4"]')) && (await page.inputValue('#comment')) === ratingComment)
  await page.check('input[name=health][value="5"]')
  await page.click('[data-testid=rate-submit]')
  await page.waitForURL(/\?msg=rating_updated$/)
  check('rating again replaces the rating instead of adding one', (await page.textContent('[data-testid=rating-count]')) === firstCount)
  await visitor.goto(`${BASE}/councils/lagos/surulere`)
  check('a comment is not shown before it is checked', !(await visitor.textContent('main')).includes(ratingComment))

  await mod.goto(`${BASE}/admin/ratings`)
  const card = mod.locator('[data-testid=pending-comment]', { hasText: ratingComment })
  check('the comment waits for a moderator', (await card.count()) === 1)
  await card.locator('text=Show who wrote this').click()
  await mod.waitForSelector('[data-testid=rater]')
  check('a moderator can see who wrote it', (await mod.textContent('[data-testid=rater]')).includes(email))
  await mod.locator('[data-testid=pending-comment]', { hasText: ratingComment }).locator('button[value=approve]').click()
  await mod.waitForURL(/msg=approved/)
  await visitor.goto(`${BASE}/councils/lagos/surulere`)
  check('an approved comment is shown, without a name', (await visitor.textContent('[data-testid=rating-comments]')).includes(ratingComment) && !(await visitor.textContent('[data-testid=council-rating]')).includes('Amaka'))
  await visitor.screenshot({ path: `${SHOTS}/er-council-rating-mobile.png`, fullPage: true })
  await visitor.goto(`${BASE}/rankings?scope=state:lagos`)
  check('the rankings list the council', !!(await visitor.$('[data-testid=rankings] a[href="/councils/lagos/surulere"]')))
  await visitor.goto(`${BASE}/rankings?scope=state:lagos&area=water&order=low`)
  check('rankings can be filtered by area', !!(await visitor.$('[data-testid=rankings] a[href="/councils/lagos/surulere"]')))
  await visitor.screenshot({ path: `${SHOTS}/er-rankings-mobile.png`, fullPage: true })
  await setRatings('off', 10)
  check('switching ratings off hides them again', (await visitor.goto(`${BASE}/rankings`)).status() === 404)

  // Government projects (D40): off until switched on; every project and update is checked before it appears.
  const setProjects = async (mode) => {
    await staff.goto(`${BASE}/admin/settings`)
    await staff.check(`input[name=projectsMode][value=${mode}]`)
    await staff.click('[data-testid=projects-settings] button[type=submit]')
    await staff.waitForSelector('[data-testid=notice]')
  }
  await setProjects('off')
  check('with projects off, nobody can see or log them', (await visitor.goto(`${BASE}/projects`)).status() === 404 && (await page.goto(`${BASE}/projects/new`)).status() === 404)
  await setProjects('public')
  await page.goto(`${BASE}/councils/lagos/surulere`)
  await page.click('[data-testid=log-project-link]')
  await page.waitForSelector('[data-testid=project-form]')
  check('logging a project from a council page fills in the place', (await page.inputValue('#state')) === 'Lagos' && (await page.inputValue('#council')) === 'surulere')
  await page.selectOption('#type', 'borehole')
  await page.fill('#title', `Borehole at Ojuelegba market ${run}`)
  await page.fill('#description', 'A borehole for the market traders was announced in March. Traders still buy water from tankers.')
  await page.fill('#locationText', 'Ojuelegba market, gate 2')
  await page.fill('#budget', '₦12 million')
  await page.check('#progress-no_work')
  await page.fill('#note', 'Only a signboard at the gate; no rig, no pipes, no tank.')
  await page.check('#truthful')
  await page.click('[data-testid=project-submit]')
  await page.waitForSelector('#source-error')
  check('a budget needs a source', (await page.textContent('#source-error')).includes('comes from'))
  await page.fill('#source', 'Signboard at the market gate')
  await page.setInputFiles('[data-testid=photo-input]', { name: 'site.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.waitForSelector('.photo-state:text("Added")')
  await page.screenshot({ path: `${SHOTS}/er-project-form-mobile.png`, fullPage: true })
  await page.click('[data-testid=project-submit]')
  await page.waitForURL(/\/projects\/new\?sent=PJ-[0-9A-Z]{6}$/)
  const projectRef = /sent=(PJ-[0-9A-Z]{6})/.exec(page.url())[1]
  check('a citizen can log a project', (await page.textContent('[data-testid=project-sent]')).includes(projectRef))
  check('a new project is not public before it is checked', (await visitor.goto(`${BASE}/projects/${projectRef}`)).status() === 404)

  // The same project logged again, to be merged.
  await page.goto(`${BASE}/projects/new?state=lagos&council=surulere`)
  await page.selectOption('#type', 'borehole')
  await page.fill('#title', `Ojuelegba market borehole ${run}`)
  await page.fill('#description', 'The market borehole that was promised this year has not been drilled.')
  await page.fill('#locationText', 'Ojuelegba market')
  await page.check('#progress-stalled')
  await page.fill('#note', 'Nothing has changed at the site for weeks.')
  await page.check('#truthful')
  await page.click('[data-testid=project-submit]')
  await page.waitForURL(/sent=PJ-/)
  const dupRef = /sent=(PJ-[0-9A-Z]{6})/.exec(page.url())[1]

  await staff.goto(`${BASE}/admin/projects`)
  check('staff see new projects waiting', (await staff.textContent('[data-testid=new-projects]')).includes(projectRef))
  await mod.goto(`${BASE}/admin/projects/${projectRef}`)
  check('a moderator cannot publish a project', !(await mod.$('[data-testid=publish-project]')))
  await staff.goto(`${BASE}/admin/projects/${projectRef}`)
  await staff.click('[data-testid=publish-project]')
  await staff.waitForURL(/msg=published/)
  check('publishing takes the status from its evidence', (await staff.textContent('[data-testid=staff-progress]')).includes('No work done'))
  await visitor.goto(`${BASE}/projects/${projectRef}`)
  check('a published project has a public page with its evidence', (await visitor.textContent('[data-testid=public-project]')).includes('No work done') && (await visitor.$$('[data-testid=evidence] > li')).length === 1)
  const projectPhoto = await visitor.$eval('[data-testid=evidence] img', (img) => img.src)
  check('its photos are public', (await visitor.request.get(projectPhoto)).status() === 200)
  check('the public page does not name who logged it', !(await visitor.textContent('main')).includes('Amaka'))
  await visitor.goto(`${BASE}/councils/lagos/surulere`)
  check('the council page lists the project', !!(await visitor.$(`[data-testid=council-projects] a[href="/projects/${projectRef}"]`)))
  await visitor.goto(`${BASE}/projects?state=lagos&progress=no_work`)
  check('the projects list can be filtered by status', !!(await visitor.$(`[data-testid=projects] a[href="/projects/${projectRef}"]`)))
  await visitor.screenshot({ path: `${SHOTS}/er-projects-mobile.png`, fullPage: true })

  // New evidence waits for a check; the status follows the latest approved evidence.
  await page.goto(`${BASE}/projects/${projectRef}/update`)
  await page.check('#progress-ongoing')
  await page.fill('#note', 'A drilling rig arrived this morning and workers are on site.')
  await page.check('#truthful')
  await page.click('[data-testid=update-submit]')
  await page.waitForURL(/msg=update_sent/)
  check('new evidence is not shown before it is checked', (await page.$$('[data-testid=evidence] > li')).length === 1 && (await page.textContent('[data-testid=public-project]')).includes('No work done'))
  await staff.goto(`${BASE}/admin/projects/${projectRef}`)
  await staff.click('[data-testid=approve-update]')
  await staff.waitForURL(/msg=update_approved/)
  await visitor.goto(`${BASE}/projects/${projectRef}`)
  check('approved evidence changes the status', (await visitor.$$('[data-testid=evidence] > li')).length === 2 && (await visitor.textContent('[data-testid=public-project] .feed-meta')).includes('Work ongoing'))
  await visitor.screenshot({ path: `${SHOTS}/er-project-page-mobile.png`, fullPage: true })

  // Duplicates are merged, keeping their evidence.
  await staff.goto(`${BASE}/admin/projects/${dupRef}`)
  await staff.selectOption('#target', projectRef)
  await staff.click('[data-testid=merge-form] button[type=submit]')
  await staff.waitForURL(new RegExp(`/admin/projects/${projectRef}\\?msg=merged`))
  check('a merged duplicate keeps its evidence', (await staff.$$('[data-testid=staff-evidence] > li')).length === 3 && (await staff.$$('[data-testid=evidence-pending]')).length === 1)
  await visitor.goto(`${BASE}/projects/${dupRef}`)
  check('a merged duplicate leads to the original', visitor.url().endsWith(`/projects/${projectRef}`))
  await staff.fill('[data-testid=evidence-pending] input[name=reason]', 'Same visit as an earlier update')
  await staff.click('[data-testid=reject-update]')
  await staff.waitForURL(/msg=update_rejected/)
  check('turned-down evidence leaves the status alone', (await staff.textContent('[data-testid=staff-progress]')).includes('Work ongoing'))
  await staff.click('text=Show who sent this project and its evidence')
  await staff.waitForURL(/who=1/)
  check('staff can see who sent a project', (await staff.textContent('main')).includes(email))
  await page.goto(`${BASE}/dashboard`)
  check('the citizen follows their project evidence', (await page.textContent('[data-testid=my-projects]')).includes(projectRef) && (await page.textContent('[data-testid=my-projects]')).includes('Not published'))
  await setProjects('off')
  check('switching projects off hides them again', (await visitor.goto(`${BASE}/projects/${projectRef}`)).status() === 404)

  // Council figures (D41): editors enter them with a source and date; imports are all-or-nothing; mistakes are withdrawn.
  const chairmanName = `Hon. Test Chairman ${run}`
  check('a moderator cannot edit council figures', (await mod.goto(`${BASE}/admin/councils`), mod.url().includes('/admin?denied=1')))
  await staff.goto(`${BASE}/admin/councils?state=lagos`)
  check('editors see every local government of a state', (await staff.$$('[data-testid=council-table] tbody tr')).length === 57)
  await staff.goto(`${BASE}/admin/councils/lagos/ikeja`)
  await staff.selectOption('#kind', 'chairman')
  await staff.fill('#value', chairmanName)
  await staff.fill('#source', '')
  await staff.click('[data-testid=fact-form] button[type=submit]')
  await staff.waitForSelector('#source-error')
  check('a figure needs a source', (await staff.textContent('#source-error')).includes('where this comes from'))
  await staff.fill('#source', 'LASIEC declared results, July 2025')
  await staff.fill('#sourceUrl', 'https://example.org/lasiec-results')
  await staff.click('[data-testid=fact-form] button[type=submit]')
  await staff.waitForSelector('[data-testid=fact-saved]')
  await staff.selectOption('#kind', 'population')
  await staff.fill('#value', '1,000,001')
  await staff.fill('#asOf', '2022-03-01')
  await staff.fill('#source', 'NPC projection for 2022')
  await staff.click('[data-testid=fact-form] button[type=submit]')
  await staff.waitForSelector('[data-testid=fact-saved]')
  await visitor.goto(`${BASE}/councils/lagos/ikeja`)
  const figures = await visitor.textContent('[data-testid=council-figures]')
  check('the council page shows the chairman with source and date', (await visitor.textContent('[data-testid=fact-chairman]')) === chairmanName && figures.includes('Source: LASIEC declared results') && /As of \d+ \w+ 20\d\d/.test(figures))
  check('an old figure is shown as possibly out of date', (await visitor.textContent('[data-testid=fact-population]')) === '1,000,001' && figures.includes('May be out of date'))

  const csvPath = path.join(SHOTS, `import-${run}.csv`)
  const lastMonth = new Date(Date.now() + 3600_000 - 31 * 86_400_000).toISOString().slice(0, 7)
  const head = 'state,council,kind,value,period,as_of,source,source_url\n'
  const { writeFileSync } = await import('node:fs')
  writeFileSync(csvPath, `${head}Lagos,Ikeja,allocation,"₦456,700,000",${lastMonth},2026-12-01,FAAC report,\nLagos,Atlantis,population,5,,2026-01-01,NPC,\n`)
  await staff.goto(`${BASE}/admin/councils/import`)
  await staff.setInputFiles('#file', csvPath)
  await staff.click('[data-testid=import-form] button[type=submit]')
  await staff.waitForSelector('[data-testid=import-errors]')
  check('an import with a wrong line imports nothing', (await staff.textContent('[data-testid=import-errors]')).includes('Line 3'))
  writeFileSync(csvPath, `${head}Lagos,Ikeja,allocation,"₦456,700,000",${lastMonth},2026-12-01,FAAC report,\nOgun,Ifo,population,"700,000",,2026-01-01,NPC projection for 2026,\n`)
  await staff.setInputFiles('#file', csvPath)
  await staff.click('[data-testid=import-form] button[type=submit]')
  await staff.waitForSelector('[data-testid=import-done]')
  check('a good import saves every row', (await staff.textContent('[data-testid=import-done]')).includes('Imported 2 figures for 2 local governments'))
  rmSync(csvPath, { force: true })
  await visitor.goto(`${BASE}/councils/lagos/ikeja`)
  check('imported allocations show on the council page', (await visitor.textContent('[data-testid=fact-allocation]')) === '₦456.7 million')
  const template = await staff.request.get(`${BASE}/admin/councils/template`)
  check('editors can download a template listing every local government', template.status() === 200 && (await template.text()).trim().split('\n').length === 812)
  const anon = await visitor.request.get(`${BASE}/admin/councils/template`, { maxRedirects: 0 })
  check('the template is for staff only', anon.status() === 404 || (anon.status() >= 300 && anon.status() < 400 && (anon.headers().location ?? '').includes('/admin/login')))

  await staff.goto(`${BASE}/admin/councils/lagos/ikeja`)
  const row = staff.locator('[data-testid=fact-history] tr', { hasText: chairmanName })
  await row.locator('summary').click()
  await row.locator('input[name=reason]').fill('Wrong person')
  await row.locator('button[type=submit]').click()
  await staff.waitForURL(/msg=withdrawn/)
  await visitor.goto(`${BASE}/councils/lagos/ikeja`)
  check('a withdrawn figure no longer shows', !(await visitor.textContent('main')).includes(chairmanName))
  await visitor.screenshot({ path: `${SHOTS}/er-council-figures-mobile.png`, fullPage: true })

  await staff.goto(`${BASE}/admin/reports/${reference}`)
  const history = await staff.textContent('[data-testid=history]')
  check('the report history records each step', ['Asked the reporter', 'Reporter replied', 'Approved', 'Published', 'Viewed the reporter'].every((t) => history.includes(t)))
  await staff.goto(`${BASE}/admin/audit`)
  const auditText = await staff.textContent('[data-testid=audit]')
  check('the activity log lists sign-ins and staff changes', ['Signed in', 'Created staff account', 'Changed their password'].every((t) => auditText.includes(t)))
  check('the activity log lists setting changes and comment checks', ['Changed a site setting', 'Approved a rating comment', 'Viewed who wrote a rating comment', 'Published a project', 'Merged a duplicate project', 'Approved project evidence', 'Added a council figure', 'Imported council figures', 'Withdrew a council figure'].every((t) => auditText.includes(t)))
  // The staff menu: a sidebar that can be collapsed to icons (remembered), and a drawer on phones.
  await staff.goto(`${BASE}/admin/settings`)
  const sideText = await staff.textContent('[data-testid=staff-sidebar] nav')
  check('the staff sidebar lists every section an admin can use', ['Review queue', 'Projects', 'Rating comments', 'Council figures', 'Staff', 'Settings', 'Activity log'].every((t) => sideText.includes(t)))
  check('the sidebar marks the current section', (await staff.textContent('[data-testid=staff-sidebar] [aria-current=page]')).trim() === 'Settings')
  await staff.click('[data-testid=staff-menu-collapse]')
  await staff.reload()
  const collapsedState = await staff.getAttribute('[data-testid=staff-sidebar]', 'data-collapsed')
  const collapsedWidth = await staff.$eval('[data-testid=staff-sidebar]', (el) => el.getBoundingClientRect().width)
  check('the sidebar collapses to icons and stays collapsed', collapsedState === 'true' && collapsedWidth < 100)
  await staff.screenshot({ path: `${SHOTS}/er-staff-sidebar-collapsed.png` })
  await staff.click('[data-testid=staff-menu-collapse]')
  await staff.reload()
  check('the sidebar opens again', (await staff.getAttribute('[data-testid=staff-sidebar]', 'data-collapsed')) === 'false')
  await staff.screenshot({ path: `${SHOTS}/er-staff-sidebar.png` })
  const phone = await staffCtx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.goto(`${BASE}/admin`)
  const hiddenFirst = !(await phone.isVisible('[data-testid=staff-sidebar]'))
  await phone.click('[data-testid=staff-menu-open]')
  await phone.waitForSelector('[data-testid=staff-sidebar].open')
  await phone.waitForTimeout(400) // the slide-in
  await phone.screenshot({ path: `${SHOTS}/er-staff-menu-mobile.png` })
  await phone.click('[data-testid=staff-sidebar] a[href="/admin/projects"]')
  await phone.waitForURL(/\/admin\/projects$/)
  await phone.waitForFunction(() => !document.querySelector('[data-testid=staff-sidebar].open'))
  check('on a phone the menu is a drawer that closes after choosing', hiddenFirst)
  await phone.close()

  const staffCookie = (await staffCtx.cookies()).find((c) => c.name.endsWith('eye_staff'))
  const actions = new Set(turnstile.checks.filter((c) => c.success).map((c) => c.action))
  check('the bot check guards joining, citizen sign-in and staff sign-in', ['join', 'login', 'staff-login'].every((a) => actions.has(a)))
  check('each bot check answer is used once', turnstile.checks.filter((c) => c.success).length === new Set(turnstile.checks.filter((c) => c.success).map((c) => c.token)).size)
  // Retention (D48): rejected reports are deleted a year after the decision, with their files; nothing else is.
  const conn = await mysql.createConnection(process.env.DATABASE_URL)
  const refs = { oldRejected: `ER-R${run.slice(-5)}`, newRejected: `ER-N${run.slice(-5)}`, oldPublished: `ER-P${run.slice(-5)}` }
  const copy = (ref, status, daysAgo) =>
    conn.query(
      `INSERT INTO reports (id, reference, citizen_id, category_id, title, description, occurred_at, state, location_text, status, reviewed_at, created_at, updated_at)
       SELECT UUID(), ?, citizen_id, category_id, ?, description, occurred_at, state, location_text, ?, NOW() - INTERVAL ? DAY, NOW() - INTERVAL ? DAY, NOW() - INTERVAL ? DAY FROM reports WHERE reference = ?`,
      [ref, `Retention test ${ref}`, status, daysAgo, daysAgo + 1, daysAgo, reference],
    )
  await copy(refs.oldRejected, 'rejected', 400)
  await copy(refs.newRejected, 'rejected', 30)
  await copy(refs.oldPublished, 'published', 400)
  const photoKey = `photos/2025/11/${'0'.repeat(8)}-0000-4000-8000-${run.padStart(12, '0')}.jpg`
  r2.objects.set(photoKey, { body: Buffer.from('old photo'), type: 'image/jpeg' })
  await conn.query(
    `INSERT INTO report_media (id, citizen_id, report_id, kind, storage_key, mime_type, byte_size, created_at)
     SELECT UUID(), citizen_id, id, 'photo', ?, 'image/jpeg', 9, NOW() - INTERVAL 401 DAY FROM reports WHERE reference = ?`,
    [photoKey, refs.oldRejected],
  )
  await page.goto(`${BASE}/reports/${refs.newRejected}`)
  check('the reporter is told when a rejected report will be deleted', /deleted, with its photos and videos, on \d{1,2} \w+ 20\d\d/.test(await page.textContent('[data-testid=delete-date]')))
  await staff.goto(`${BASE}/admin/reports/${refs.newRejected}`)
  check('staff see when a rejected report will be deleted', (await staff.textContent('[data-testid=delete-date]')).includes('unless it is reopened'))
  const exists = async (ref) => (await conn.query('SELECT COUNT(*) AS n FROM reports WHERE reference = ?', [ref]))[0][0].n > 0
  const deletedOld = await waitFor(async () => !(await exists(refs.oldRejected)), 30_000)
  check('a report rejected over a year ago is deleted', deletedOld)
  check('its photo is deleted from R2', !r2.objects.has(photoKey))
  check('its photo record goes with it', (await conn.query('SELECT COUNT(*) AS n FROM report_media WHERE storage_key = ?', [photoKey]))[0][0].n === 0)
  check('recent rejected and old published reports are kept', (await exists(refs.newRejected)) && (await exists(refs.oldPublished)))
  const [[audit]] = await conn.query("SELECT target_label, actor_name FROM audit_log WHERE action = 'report.deleted_retention' ORDER BY created_at DESC LIMIT 1")
  check('the deletion is in the activity log, by reference only', audit?.target_label === refs.oldRejected && audit.actor_name === 'EyeReport')
  await conn.end()

  check('staff cookie is httpOnly and SameSite=Lax', !!staffCookie && staffCookie.httpOnly && staffCookie.sameSite === 'Lax')
} catch (e) {
  console.error(e)
  failed++
} finally {
  await browser?.close()
  try {
    process.kill(-app.pid, 'SIGTERM')
  } catch {}
  mux.close()
  void r2.close()
  void turnstile.close()
  eyeTv.close()
  rmSync(OUTBOX, { recursive: true, force: true })
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll EyeReport checks passed')
process.exit(failed ? 1 : 0)
