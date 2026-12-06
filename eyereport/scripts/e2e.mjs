/**
 * EyeReport end-to-end check against a production build. Emails go to a folder (MAIL_OUTBOX_DIR), so the test
 * reads the codes from there.
 *   npm run build && npm run db:migrate && npm run test:e2e
 */
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const PORT = Number(process.env.E2E_APP_PORT ?? 3100)
const BASE = `http://localhost:${PORT}`
const OUTBOX = path.resolve('.e2e-mail')
const SHOTS = path.resolve('screenshots')
rmSync(OUTBOX, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })

// Started in its own process group so the whole server stops at the end (npx alone would leave it running).
const app = spawn('npx', ['next', 'start', '-p', String(PORT)], {
  detached: true,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, SITE_URL: BASE, MAIL_OUTBOX_DIR: OUTBOX, SMTP_HOST: '', MAIL_FROM: '' },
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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })

  // Headers
  const res = await fetch(`${BASE}/`)
  check('home page answers 200', res.status === 200)
  check('content security policy is set', /script-src 'self' 'nonce-/.test(res.headers.get('content-security-policy') ?? ''))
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
  await other.click('button[type=submit]')
  await other.waitForURL(/\/verify\?via=join/)
  const notice = mails().at(-1)
  check('joining with a used email sends a notice, not a code', notice.to === email && notice.subject === 'Your EyeReport account')

  // Cookies
  const cookies = await page.context().cookies()
  const session = cookies.find((c) => c.name.endsWith('eye_citizen'))
  check('session cookie is httpOnly and SameSite=Lax', !!session && session.httpOnly && session.sameSite === 'Lax')
} catch (e) {
  console.error(e)
  failed++
} finally {
  await browser?.close()
  try {
    process.kill(-app.pid, 'SIGTERM')
  } catch {}
  rmSync(OUTBOX, { recursive: true, force: true })
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll EyeReport checks passed')
process.exit(failed ? 1 : 0)
