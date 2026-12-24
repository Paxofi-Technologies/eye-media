import { chromium } from 'playwright'
/**
 * End-to-end smoke suite: drives the real app in Chromium against a seeded database.
 *   npm run db:seed -- --reset && npm run build && npm start   (in another terminal)
 *   E2E_PASSWORD=<SEED_ADMIN_PASSWORD> npm run test:e2e
 * Screenshots of every key screen are written to ./screenshots for design review.
 */
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000'
const OUT = process.env.E2E_SCREENSHOTS ?? 'screenshots'
const PW = process.env.E2E_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD
if (!PW) throw new Error('Set E2E_PASSWORD to the seeded staff password')
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const errors = []
const results = []
const RUN = Date.now().toString(36)
const STORY = `Collapsed drainage cover on Herbert Macaulay Way ${RUN}`
const MOCK = process.env.E2E_MOCK_URL
if (!MOCK) throw new Error('Run this suite with `npm run test:e2e` (it starts the mock Mux server).')
const mockState = async () => (await fetch(MOCK + '/__mock/state')).json()
const mockPost = async (path) => (await fetch(MOCK + path, { method: 'POST' })).json()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// A 9MB "video": a real MP4 header followed by padding, so the upload spans two 8MB chunks.
const fakeMp4 = (bytes) => {
  const buf = Buffer.alloc(bytes)
  Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]).copy(buf)
  return buf
}
const check = (name, cond) => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name}`) }

async function newPage(ctx) {
  const p = await ctx.newPage()
  p.on('console', (m) => {
    if (m.type() === 'error' && !/image\.mux\.com|mux-player|stream\.mux\.com|ERR_NAME_NOT_RESOLVED|ERR_BLOCKED_BY_CLIENT|ERR_TUNNEL_CONNECTION_FAILED|status of 404/.test(m.text())) errors.push(`${p.url()} :: ${m.text()}`) })
  p.on('pageerror', (e) => errors.push(`${p.url()} :: ${e.message}`))
  return p
}

// ---------- public, desktop ----------
const desk = await browser.newContext({ viewport: { width: 1366, height: 900 } })
let p = await newPage(desk)
await p.goto(BASE + '/')
check('root redirects to /tv', p.url().endsWith('/tv'))
check('home shows LIVE NOW hero', await p.getByText('LIVE NOW').isVisible())
check('home has editor picks', await p.getByRole('heading', { name: "Editor's picks" }).isVisible())
await p.screenshot({ path: `${OUT}/01-home-desktop.png`, fullPage: true })

await p.goto(BASE + '/tv/live')
check('live page shows concurrent streams', await p.getByText(/streams on air/).isVisible())
await p.screenshot({ path: `${OUT}/02-live-desktop.png`, fullPage: true })

await p.goto(BASE + '/tv/schedule')
check('schedule has date strip with today', await p.locator('.date-strip a[aria-current="date"]').getByText('TODAY').isVisible())
check('TV guide lists the live broadcast as live', await p.locator('.schedule-row.phase-live').first().isVisible())
await p.screenshot({ path: `${OUT}/02b-schedule-desktop.png`, fullPage: true })
await p.goto(BASE + '/tv/schedule?city=Abuja&date=2026-02-30')
check('schedule ignores invalid dates and filters by city', (await p.locator('.schedule-row').count()) <= 1)

await p.goto(BASE + '/tv/archive')
await p.fill('#q', 'pothole')
await p.getByRole('button', { name: 'Search' }).click()
await p.waitForURL(/q=pothole/)
check('archive search finds pothole report', await p.getByText('Pothole on Admiralty Way').first().isVisible())
await p.goto(BASE + '/tv/archive?category=public-safety&range=all')
await p.screenshot({ path: `${OUT}/03-archive-desktop.png`, fullPage: true })
check('category filter returns 3', (await p.locator('.result-count').innerText()).startsWith('3'))

await p.goto(BASE + '/tv/third-mainland-bridge-gridlock-day-three')
check('detail page has title', await p.getByRole('heading', { level: 1 }).innerText() === 'Third Mainland Bridge gridlock enters its third day as repairs continue')
const ld = await p.locator('script[type="application/ld+json"]').count()
check('detail has JSON-LD', ld === 1)
check('a video without media shows a notice, not a player', await p.locator('.player .unavailable').isVisible())
const detailHtml = await p.content()
check('no YouTube embeds or images anywhere (YouTube support removed)', !/youtube-nocookie|ytimg/.test(detailHtml) && !(await p.content()).includes('<iframe'))
await p.screenshot({ path: `${OUT}/04-video-detail-desktop.png`, fullPage: true })

// ---------- no public submissions on Eye TV ----------
await p.goto(BASE + '/tv/submit')
check('old submit page redirects to the home page', new URL(p.url()).pathname === '/tv')
check('no "Report a story" link anywhere in the public nav', (await p.getByRole('link', { name: 'Report a story' }).count()) === 0)
const anonUpload = await (await browser.newContext()).request.post(BASE + '/api/uploads', {
  headers: { origin: BASE },
  data: { purpose: 'staff', name: 'x.mp4', size: 1000 },
})
check('anonymous upload is refused', anonUpload.status() === 403)

// ---------- reporter creates a video from their device and sends it for review ----------
const repCtx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
const rp = await newPage(repCtx)
await rp.goto(BASE + '/admin/login')
await rp.fill('#email', 'reporter@eyemedia.local')
await rp.fill('#password', PW)
await rp.getByRole('button', { name: 'Sign in' }).click()
await rp.waitForURL(BASE + '/admin')
await rp.goto(BASE + '/admin/videos/new')
await rp.fill('#title', STORY)
await rp.fill('#description', 'A drainage cover has collapsed near the Yaba bus stop and two okadas have already fallen in this morning.')
await rp.selectOption('#categoryId', { index: 1 })
await rp.fill('#location', 'Yaba, Lagos')
await rp.setInputFiles('.dropzone input[type=file]', { name: 'drainage.mp4', mimeType: 'video/mp4', buffer: fakeMp4(9 * 1024 * 1024) })
await rp.getByText('✓ drainage.mp4').waitFor({ timeout: 60000 })
check('reporter uploads a video from the device straight to Mux', true)
await rp.getByRole('button', { name: 'Create draft' }).click()
await rp.waitForURL(/\/admin\/videos\/[0-9a-f-]{36}\?created=1/)
const reporterVideoUrl = rp.url().split('?')[0]
check('reporter has no publish button', (await rp.getByRole('button', { name: 'Publish now' }).count()) === 0)
for (let i = 0; i < 20 && !(await mockState()).webhooks.some((w) => w.type === 'video.asset.ready' && w.status === 200); i++) await sleep(500)
await sleep(1500)
await rp.goto(reporterVideoUrl)
await rp.getByRole('button', { name: 'Submit for review' }).click()
await rp.waitForLoadState('networkidle')
await rp.goto(reporterVideoUrl)
check('reporter sent the video for review (now read-only)', (await rp.getByRole('button', { name: 'Submit for review' }).count()) === 0 && (await rp.getByRole('button', { name: 'Move back to draft' }).count()) === 1)
// reporter adds a video by link instead of uploading
const LINK_TITLE = `Reporter link video ${RUN}`
const LINK_URL = `https://files.example.com/reporter/${RUN}.mp4`
await rp.goto(BASE + '/admin/videos/new')
await rp.fill('#title', LINK_TITLE)
await rp.fill('#videoUrl', 'http://insecure.example.com/a.mp4')
await rp.getByRole('button', { name: 'Create draft' }).click()
check('a non-https video link is refused', await rp.getByText('Use a full https:// link to the video file.').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
check('a failed save keeps what the reporter typed', (await rp.inputValue('#title')) === LINK_TITLE)
await rp.fill('#videoUrl', LINK_URL)
await rp.getByRole('button', { name: 'Create draft' }).click()
await rp.waitForURL(/\/admin\/videos\/[0-9a-f-]{36}\?created=1/)
const linkAsset = (await mockState()).assets.find((x) => x.input?.[0]?.url === LINK_URL)
check('a pasted video link is imported by Mux, private (signed only)', Boolean(linkAsset) && linkAsset.playback_ids.length === 1 && linkAsset.playback_ids[0].policy === 'signed')
check('the video appears on the reporter’s video page', await rp.getByText(/processing/i).first().isVisible())
await rp.goto(BASE + '/admin/videos')
check('reporter registry lists their own video but not colleagues’', (await rp.getByText(STORY).first().isVisible()) && (await rp.locator('.admin-table').innerText()).includes('Ngozi Fadipe') === false)
await rp.screenshot({ path: `${OUT}/05-reporter-registry.png`, fullPage: true })

// ---------- EyeReport hand-off (automatic, signed) ----------
const ER_SECRET = process.env.E2E_EYEREPORT_SECRET
const ER_ID = `ER-${RUN}`
const ER_TITLE = `EyeReport handover ${RUN}`
async function sendToEyeTv(payload, secret = ER_SECRET) {
  const raw = JSON.stringify(payload)
  const t = Math.floor(Date.now() / 1000)
  const v1 = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')
  const res = await fetch(BASE + '/api/integrations/eye-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-EyeReport-Signature': `t=${t},v1=${v1}` },
    body: raw,
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}
const erPayload = { externalId: ER_ID, title: ER_TITLE, description: 'Handed over from EyeReport after moderation.', category: 'public-safety', location: 'Ojota, Lagos', videoUrl: 'https://files.example.com/er/1042.mp4?sig=abc' }
check('hand-off with a wrong secret is refused', (await sendToEyeTv(erPayload, 'wrong-secret')).status === 401)
check('hand-off refuses citizen details', (await sendToEyeTv({ ...erPayload, externalId: ER_ID + 'x', phone: '+234 801 234 5678' })).status === 400)
const er1 = await sendToEyeTv(erPayload)
check('EyeReport hand-off creates a pending Eye TV video', er1.status === 201 && er1.body.status === 'pending')
const ER2_TITLE = `EyeReport second ${RUN}`
const er2b = await sendToEyeTv({ ...erPayload, externalId: ER_ID + '-b', title: ER2_TITLE, videoUrl: 'https://files.example.com/er/1043.mp4' })
check('a second hand-over is accepted', er2b.status === 201)
const er2 = await sendToEyeTv(erPayload)
check('repeating the hand-off does not create a second video', er2.status === 200 && er2.body.duplicate === true && er2.body.id === er1.body.id)
const erAsset = (await mockState()).assets.find((x) => x.input?.[0]?.url === erPayload.videoUrl)
check('Mux is asked to fetch the file, private (signed only)', Boolean(erAsset) && erAsset.playback_ids.length === 1 && erAsset.playback_ids[0].policy === 'signed')
const erPage = await (await browser.newContext()).newPage()
const erPublic = await erPage.request.get(BASE + `/tv/archive?q=${RUN}&range=all`)
check('handed-over video is not public until an editor publishes it', !(await erPublic.text()).includes(ER_TITLE))

// ---------- mobile ----------
const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 2 })
const m = await newPage(mob)
await m.goto(BASE + '/tv')
const overflow = await m.evaluate(() => document.documentElement.scrollWidth > 390)
check('mobile home has no horizontal overflow', !overflow)
await m.screenshot({ path: `${OUT}/07-home-mobile.png`, fullPage: true })
await m.goto(BASE + '/tv/flood-watch-ajah-drains-overflow')
check('mobile detail has no horizontal overflow', !(await m.evaluate(() => document.documentElement.scrollWidth > 390)))
for (const path of ['/tv/live', '/tv/schedule', '/tv/archive', '/tv/editorial-policy']) {
  await m.goto(BASE + path)
  check(`mobile ${path} has no horizontal overflow`, !(await m.evaluate(() => document.documentElement.scrollWidth > 390)))
}
await m.screenshot({ path: `${OUT}/08-video-mobile.png`, fullPage: true })

// ---------- admin: bad login, then editor ----------
const ed = await browser.newContext({ viewport: { width: 1366, height: 900 } })
const a = await newPage(ed)
await a.goto(BASE + '/admin/videos')
check('admin redirects to login with next', a.url().includes('/admin/login?next=%2Fadmin%2Fvideos'))
await a.fill('#email', 'editor@eyemedia.local')
await a.fill('#password', 'wrong-password-123')
await a.getByRole('button', { name: 'Sign in' }).click()
await a.getByText('Incorrect email or password.').waitFor()
check('wrong password rejected', true)
await a.waitForTimeout(800)
await a.fill('#email', 'editor@eyemedia.local')
await a.fill('#password', PW)
await a.getByRole('button', { name: 'Sign in' }).click()
await a.waitForURL(/\/admin\/videos$/)
check('login honours next param', a.url().endsWith('/admin/videos'))
await a.screenshot({ path: `${OUT}/09-admin-registry.png`, fullPage: true })

await a.goto(BASE + '/admin')
check('queue lists the reporter video', await a.getByText(STORY).isVisible())
check('queue shows the EyeReport hand-over', await a.getByText(ER_TITLE).isVisible())
await a.getByText(STORY).click()
await a.waitForURL(/id=/)
check('editor can preview the uploaded video', await a.locator('.review-panel .player .poster').isVisible())
let st = await mockState()
const asset = st.assets.find((x) => x.playback_ids.length)
const privateId = asset.playback_ids[0].id
check('unpublished upload is private (signed playback only)', asset.playback_ids.length === 1 && asset.playback_ids[0].policy === 'signed')
for (let i = 0; i < 20 && !(await mockState()).webhooks.some((w) => w.type === 'video.asset.ready' && w.status === 200); i++) await sleep(500)
check('Mux webhook (asset ready) accepted', (await mockState()).webhooks.some((w) => w.type === 'video.asset.ready' && w.status === 200))
check('forged webhook is rejected', (await mockPost('/__mock/bad-webhook')).status === 401)
const approve = a.getByRole('button', { name: /Approve & publish/ })
check('approve disabled until checklist complete', await approve.isDisabled())
await a.screenshot({ path: `${OUT}/10-admin-queue-review.png`, fullPage: true })
for (const box of await a.locator('.checklist input[type=checkbox]').all()) await box.check()
check('approve enabled after checklist', await approve.isEnabled())
await approve.click()
await a.waitForURL(BASE + '/admin')
check('approved item left the queue', !(await a.getByText(STORY).isVisible()))
st = await mockState()
const publicPb = st.assets.find((x) => x.id === asset.id).playback_ids.find((x) => x.policy === 'public')
check('publishing adds a public playback id on Mux', Boolean(publicPb))

// the EyeReport hand-over: editor approves one and rejects the other; EyeReport is told about both
async function reviewEyeReport(title, decision, note) {
  await a.goto(BASE + '/admin')
  await a.getByText(title).click()
  await a.waitForURL(/id=/)
  if (decision === 'approved') {
    for (const box of await a.locator('.checklist input[type=checkbox]').all()) await box.check()
    await a.getByRole('button', { name: /Approve & publish/ }).click()
  } else {
    await a.fill('#notes', note)
    await a.getByRole('button', { name: /Reject/ }).click()
  }
  await a.waitForURL(BASE + '/admin')
}
for (let i = 0; i < 30 && (await mockState()).assets.filter((x) => x.input && x.status === 'ready').length < 2; i++) await sleep(500)
await sleep(1500)
await reviewEyeReport(ER_TITLE, 'approved')
await reviewEyeReport(ER2_TITLE, 'rejected', 'INTERNAL-NOTE-do-not-share')
let cbs = []
for (let i = 0; i < 20 && cbs.length < 2; i++) { cbs = (await mockState()).callbacks; await sleep(500) }
const cbPub = cbs.find((c) => c.body.event === 'video.published')
const cbRej = cbs.find((c) => c.body.event === 'video.rejected')
check('EyeReport is told when the video is published (signed)', Boolean(cbPub) && cbPub.valid && cbPub.body.externalId === ER_ID && cbPub.body.eyeTvUrl.includes('/tv/'))
check('EyeReport is told when the video is rejected', Boolean(cbRej) && cbRej.valid && cbRej.body.externalId === ER_ID + '-b')
check('the internal rejection note is never sent', !JSON.stringify(cbs).includes('INTERNAL-NOTE'))

// reject without note -> error
await a.locator('.q-item').first().click()
await a.waitForURL(/id=/)
await a.getByRole('button', { name: /Reject/ }).click()
check('reject requires a note', await a.getByText('Add a note explaining why').waitFor({ timeout: 8000 }).then(() => true, () => false))

// published publicly, PII not exposed
const pub = await newPage(desk)
await pub.goto(BASE + `/tv/archive?q=${RUN}&range=all`)
await pub.locator('main').getByText(STORY).first().click()
await pub.waitForURL(/\/tv\/collapsed-drainage/)
const html = await pub.content()
check('approved story is public', html.includes(STORY))
check('public page never contains the private playback id', !html.includes(privateId))
check('public page uses the public playback id (poster)', html.includes(publicPb.id))
await pub.getByRole('button', { name: /^Play:/ }).click()
check('click-to-play loads the Mux player', await pub.locator('mux-player').first().waitFor({ timeout: 15000 }).then(() => true, () => false))

// staff upload on a new registry video + pagination
await a.goto(BASE + '/admin/videos/new')
await a.fill('#title', `Staff upload ${RUN}`)
await a.selectOption('#categoryId', { index: 1 })
await a.setInputFiles('.dropzone input[type=file]', { name: 'studio.mp4', mimeType: 'video/mp4', buffer: fakeMp4(300 * 1024) })
await a.getByText('✓ studio.mp4').waitFor({ timeout: 30000 })
await a.getByRole('button', { name: 'Create draft' }).click()
await a.waitForURL(/\/admin\/videos\/[0-9a-f-]{36}\?created=1/)
check('staff video created from an uploaded file', await a.locator('.player').first().isVisible())
st = await mockState()
const staffAsset = st.assets.find((x) => x.id !== asset.id && !x.input && x.playback_ids.length === 1 && x.playback_ids[0].policy === 'signed')
check('draft staff video is private on Mux', Boolean(staffAsset))
const staffUrl = a.url().split('?')[0]
for (let i = 0; i < 20 && !(await mockState()).assets.find((x) => x.id === staffAsset.id && x.status === 'ready'); i++) await sleep(500)
await sleep(1500) // webhook delivery
await a.goto(staffUrl)
await a.getByRole('button', { name: 'Publish now' }).click()
await a.waitForLoadState('networkidle')
st = await mockState()
check('publishing from the editor adds the public id', st.assets.find((x) => x.id === staffAsset.id).playback_ids.some((x) => x.policy === 'public'))
await a.goto(staffUrl)
await a.getByRole('button', { name: 'Unpublish', exact: true }).click()
await a.waitForLoadState('networkidle')
st = await mockState()
check('unpublishing removes the public id again', st.assets.find((x) => x.id === staffAsset.id).playback_ids.every((x) => x.policy === 'signed'))
await a.goto(BASE + '/admin/videos')
check('registry paginates 10 per page', (await a.locator('.admin-table tbody tr').count()) === 10 && (await a.locator('.pager').isVisible()))
await a.locator('.pager').getByRole('link', { name: 'Page 2' }).click()
await a.waitForURL(/page=2/)
check('registry page 2 loads', (await a.locator('.admin-table tbody tr').count()) > 0)

// ---------- Eye TV channel scheduler (CR-001) ----------
const lagosDate = (offsetDays) => new Date(Date.now() + 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10)
const D1 = lagosDate(30)
const D2 = lagosDate(31)
const CH_TITLE = `Channel programme ${RUN}`
await a.goto(BASE + '/admin/videos/new')
await a.fill('#title', CH_TITLE)
await a.selectOption('#categoryId', { index: 1 })
await a.setInputFiles('.dropzone input[type=file]', { name: 'prog.mp4', mimeType: 'video/mp4', buffer: fakeMp4(200 * 1024) })
await a.getByText('✓ prog.mp4').waitFor({ timeout: 30000 })
await a.selectOption('#rightsBasis', 'original')
await a.getByRole('button', { name: 'Create draft' }).click()
await a.waitForURL(/\/admin\/videos\/[0-9a-f-]{36}\?created=1/)
const chVideoUrl = a.url().split('?')[0]
for (let i = 0; i < 20; i++) {
  await sleep(700)
  await a.goto(chVideoUrl)
  if (!(await a.getByText(/still processing/).count())) break
}
await a.getByRole('button', { name: 'Approve for channel only' }).click()
await a.waitForLoadState('networkidle')
await a.goto(chVideoUrl)
check('a video can be approved for the channel only', await a.locator('.status-approved').first().isVisible())
const chPublic = await (await browser.newContext()).request.get(BASE + `/tv/archive?q=${RUN}&range=all`)
check('a channel-only video is not in the public archive', !(await chPublic.text()).includes(CH_TITLE))

await a.goto(BASE + `/admin/channel?date=${D1}`)
check('channel scheduler opens', await a.getByRole('heading', { name: 'Channel schedule' }).isVisible())
await a.selectOption('#ch-video', await a.locator('#ch-video option', { hasText: CH_TITLE }).first().getAttribute('value'))
await a.getByRole('button', { name: 'Add to schedule' }).click()
await a.getByText(`${CH_TITLE} added at 07:00`).waitFor({ timeout: 10000 })
check('first programme starts at the on-air time', true)
await a.selectOption('#ch-video', await a.locator('#ch-video option', { hasText: CH_TITLE }).first().getAttribute('value'))
await a.getByRole('button', { name: 'Add to schedule' }).click()
await a.waitForLoadState('networkidle')
check('second programme chains straight after the first', (await a.getByTestId('channel-slot').count()) === 2)
check('gaps inside on-air hours are flagged', (await a.getByTestId('channel-warnings').innerText()).includes('Nothing scheduled from'))
await a.getByTestId('channel-slot').nth(1).getByRole('button', { name: 'Move earlier' }).click()
await a.getByText('Moved.').waitFor({ timeout: 10000 })
check('a programme can be moved earlier', true)
await a.getByTestId('channel-slot').first().getByRole('button', { name: 'Remove' }).click()
await a.getByText('Removed from the schedule.').waitFor({ timeout: 10000 })
check('removing an item closes the gap', (await a.getByTestId('channel-slot').count()) === 1 && (await a.getByTestId('channel-slot').first().innerText()).startsWith('07:00'))
await a.fill('#ch-to', D2)
await a.getByRole('button', { name: 'Copy', exact: true }).click()
await a.getByText(/Copied 1 item/).waitFor({ timeout: 10000 })
check('a day can be copied to another day', a.url().includes(D2) && (await a.getByTestId('channel-slot').count()) === 1)
await a.goto(BASE + `/admin/channel?date=${D1}`)
await a.getByTestId('channel-slot').first().getByRole('button', { name: 'Remove' }).click()
await a.getByText('Removed from the schedule.').waitFor({ timeout: 10000 })
await a.fill('#ch-q', 'nothing-matches-this-zzz')
await a.getByRole('button', { name: 'Search' }).click()
await a.waitForURL(/q=nothing/)
check('the video picker only lists cleared, approved videos', (await a.locator('#ch-video option').count()) === 1)
await a.screenshot({ path: `${OUT}/12b-admin-channel.png`, fullPage: true })

await a.goto(BASE + '/admin/channel/settings')
await a.selectOption('#fb-video', await a.locator('#fb-video option', { hasText: CH_TITLE }).first().getAttribute('value'))
await a.getByRole('button', { name: 'Add to fallback' }).click()
await a.getByText('Added to the fallback playlist.').waitFor({ timeout: 10000 })
check('a video can be added to the fallback playlist', (await a.getByTestId('fallback-item').count()) === 1)
await a.fill('#oa-start', '06:00')
await a.fill('#oa-end', '23:30')
await a.getByRole('button', { name: 'Save' }).click()
await a.getByText('Settings saved.').waitFor({ timeout: 10000 })
check('on-air hours can be changed', (await a.inputValue('#oa-start')) === '06:00')

// takedown: withdrawing the video flags its slot and removes it from the picker
await a.goto(BASE + `/admin/channel?date=${D2}`)
await a.goto(chVideoUrl)
await a.getByRole('button', { name: 'Withdraw from the channel' }).click()
await a.waitForLoadState('networkidle')
await a.goto(BASE + `/admin/channel?date=${D2}`)
check('a withdrawn video is flagged in the schedule', (await a.getByTestId('channel-warnings').innerText()).includes('Not approved'))

// channel audience (FR-14.12): the player's beats are checked; the page shows counts only
const anonCtx = await browser.newContext()
const chNow = await (await anonCtx.request.get(BASE + '/api/channel/now')).json()
const beat = (data, origin = BASE) => anonCtx.request.post(BASE + '/api/channel/beat', { headers: { origin }, data })
check('a viewing beat from another site is refused', (await beat({ sid: 'e2e-tab-000001', key: chNow.key }, 'https://example.org')).status() === 403)
check('a viewing beat for an item not on air is refused', (await beat({ sid: 'e2e-tab-000001', key: 'slot:not-on-air' })).status() === 409)
check('a malformed viewing beat is refused', (await beat({ sid: 'x', key: chNow.key })).status() === 400)
if (['program', 'fallback', 'live'].includes(chNow.state)) {
  check('a viewing beat for the item on air is accepted', (await beat({ sid: 'e2e-tab-000001', key: chNow.key })).status() === 204)
}
await a.goto(BASE + '/admin/audience')
check('channel audience page opens', await a.getByRole('heading', { name: 'Channel audience' }).isVisible())
await a.screenshot({ path: `${OUT}/12c-admin-audience.png`, fullPage: true })

// live events on Mux: schedule → stream created → key → go live → public → simulcast → encoder stops → replay
const EVENT = `E2E live event ${RUN}`
await a.goto(BASE + '/admin/live')
await a.screenshot({ path: `${OUT}/11-admin-live.png`, fullPage: true })
await a.fill('#le-title', EVENT)
await a.fill('#le-start', '2030-01-01T10:00')
await a.fill('#le-city', 'Kano')
await a.getByRole('button', { name: 'Add to schedule' }).click()
await a.waitForURL(/\/admin\/live\/[0-9a-f-]{36}\?created=1/)
check('live event scheduled', await a.getByText('Event scheduled.').isVisible())
const eventUrl = a.url().split('?')[0]
check('stream settings are shown (RTMPS server)', await a.getByText('rtmps://global-live.mux.com:443/app').isVisible())
st = await mockState()
const stream = st.streams.at(-1)
check('a private Mux stream was created', Boolean(stream) && stream.playback_ids.length === 1 && stream.playback_ids[0].policy === 'signed')
check('stream key is hidden until requested', (await a.getByTestId('stream-key').count()) === 0 && !(await a.content()).includes(stream.stream_key))
await a.getByRole('button', { name: 'Show key' }).click()
await a.getByTestId('stream-key').waitFor()
check('editor can reveal the stream key', (await a.getByTestId('stream-key').innerText()) === stream.stream_key)
await a.screenshot({ path: `${OUT}/11b-admin-live-stream.png`, fullPage: true })

await a.getByRole('button', { name: 'Go live' }).click()
await a.getByRole('button', { name: 'End stream' }).waitFor()
st = await mockState()
check('going live adds the public playback id', (await mockState()).streams.find((x) => x.id === stream.id).playback_ids.some((x) => x.policy === 'public'))
const pubLive = await newPage(desk)
await pubLive.goto(BASE + '/tv/live')
check('new event appears with other live streams', await pubLive.getByText(EVENT).first().isVisible())
check('live page never contains the private playback id', !(await pubLive.content()).includes(stream.playback_ids[0].id))

// on-air graphics (D24): lower thirds and the logo over the player
const eventId = eventUrl.split('/').pop()
const NAME = `Amara Test ${RUN}`
const onAir = async (q) => (await anonCtx.request.get(BASE + '/api/on-air?' + q)).json()
await a.goto(eventUrl)
await a.fill('#oa-line1', `Prepared ${RUN}`)
await a.getByRole('button', { name: 'Save for later' }).click()
await a.getByTestId('oa-item').first().waitFor()
check('a prepared lower third is saved but not on air', (await onAir(`event=${eventId}`)).graphic === null)
await a.fill('#oa-line1', NAME)
await a.fill('#oa-line2', 'Reporter, Ajah')
await a.getByRole('button', { name: 'Show now' }).click()
await a.getByTestId('oa-status').getByText('On air', { exact: true }).waitFor()
const shownNow = await onAir(`event=${eventId}`)
check('showing a lower third puts it on air at once', shownNow.graphic?.line1 === NAME && shownNow.graphic.kicker === 'Live from Kano')
check('the logo is on by default, top right', shownNow.logo?.corner === 'tr')
await a.screenshot({ path: `${OUT}/11d-admin-lower-thirds.png`, fullPage: true })
const viewer = await newPage(desk)
await viewer.goto(BASE + `/tv/live/${eventId}`)
check('nothing is drawn before the viewer presses play', (await viewer.getByTestId('oa-logo').count()) === 0)
await viewer.locator('.player .poster').click()
await viewer.getByTestId('oa-lower').getByText(NAME).waitFor({ timeout: 10000 })
check('viewers see the lower third and the logo over the player', await viewer.getByTestId('oa-logo').isVisible())
await viewer.waitForFunction(() => document.querySelector('mux-player')?.mediaController?.fullscreenElement?.classList.contains('player'))
await viewer.evaluate(() => document.querySelector('.player').requestFullscreen())
check('full screen keeps the graphics', await viewer.evaluate(() => Boolean(document.fullscreenElement?.querySelector('[data-testid=oa-logo]'))))
await viewer.evaluate(() => document.exitFullscreen())
await a.getByRole('button', { name: `Edit ${NAME}` }).click()
await a.fill('#oa-line1', `${NAME} corrected`)
await a.getByRole('button', { name: 'Save correction' }).click()
await viewer.getByTestId('oa-lower').getByText(`${NAME} corrected`).waitFor({ timeout: 15000 })
check('a spelling correction reaches viewers while it is on air', true)
await a.getByTestId('oa-item').filter({ hasText: 'Prepared' }).getByRole('button', { name: 'Show' }).click()
await a.locator('[data-testid=oa-item][data-on]').filter({ hasText: 'Prepared' }).waitFor()
check('showing another one replaces it', (await onAir(`event=${eventId}`)).graphic.line1 === `Prepared ${RUN}` && (await a.locator('[data-testid=oa-item][data-on]').count()) === 1)
await a.getByTestId('oa-item').filter({ hasText: 'Prepared' }).getByRole('button', { name: 'Hide' }).click()
await a.getByTestId('oa-status').getByText('Nothing on air').waitFor()
await viewer.locator('.oa-lower:not(.oa-off)').waitFor({ state: 'detached', timeout: 15000 })
check('hiding takes it off for viewers', (await onAir(`event=${eventId}`)).graphic === null)
await a.selectOption('#oa-hold', '8')
await a.fill('#oa-line1', `Timed ${RUN}`)
await a.getByRole('button', { name: 'Show now' }).click()
await a.getByTestId('oa-status').getByText('On air', { exact: true }).waitFor()
await a.getByTestId('oa-status').getByText('Nothing on air').waitFor({ timeout: 12000 })
check('a timed lower third leaves by itself', (await onAir(`event=${eventId}`)).graphic === null)
// left on air on purpose: ending the event must clear it (checked below)
await a.getByTestId('oa-item').filter({ hasText: 'corrected' }).getByRole('button', { name: 'Show' }).click()
await a.getByTestId('oa-status').getByText('On air', { exact: true }).waitFor()

await a.goto(BASE + '/admin/on-air')
await a.getByRole('button', { name: 'Breaking news' }).click()
await a.fill('#oa-line1', `Breaking ${RUN}`)
await a.fill('#oa-line2', 'first item; second item')
await a.getByRole('button', { name: 'Show now' }).click()
await a.getByTestId('oa-status').getByText('On air', { exact: true }).waitFor()
check('breaking news goes on the channel', (await onAir('channel=1')).graphic?.kind === 'news')
check('breaking news wins over the event on the channel', (await onAir(`channel=1&event=${eventId}`)).graphic.line1 === `Breaking ${RUN}`)
check('channel graphics stay off the event page', (await onAir(`event=${eventId}`)).graphic.line1 === `${NAME} corrected`)
await a.screenshot({ path: `${OUT}/11e-admin-on-air.png`, fullPage: true })
await a.getByTestId('oa-item').first().getByRole('button', { name: 'Hide' }).click()
await a.getByTestId('oa-status').getByText('Nothing on air').waitFor()
await a.selectOption('#logoCorner', 'tl')
await a.getByRole('button', { name: 'Save', exact: true }).click()
await a.getByText('Viewers see the change').waitFor()
check('the logo can be moved to another corner', (await onAir('channel=1')).logo.corner === 'tl')
await a.selectOption('#logoCorner', 'tr')
await a.getByRole('button', { name: 'Save', exact: true }).click()
await sleep(800)
check('a malformed event id is refused', (await anonCtx.request.get(BASE + '/api/on-air?event=x')).status() === 400)
check('new live streams are not stamped with the logo unless staff turn it on', !(await mockState()).streams.some((x) => x.new_asset_settings?.inputs))

// simulcast (optional): the destination's key is sent to Mux and never shown again
await a.goto(eventUrl)
await a.selectOption('#sc-kind', 'youtube')
await a.fill('#sc-key', 'abcd-efgh-ijkl-mnop')
await a.getByRole('button', { name: 'Add destination' }).click()
await a.getByText('Destination added.').waitFor()
st = await mockState()
check('simulcast destination added on Mux', st.streams.find((x) => x.id === stream.id).simulcast_targets.length === 1)
check('simulcast key is not displayed', !(await a.content()).includes('abcd-efgh-ijkl-mnop'))
await a.getByRole('button', { name: 'Remove' }).click()
await a.waitForLoadState('networkidle')
check('simulcast destination removed', (await mockState()).streams.find((x) => x.id === stream.id).simulcast_targets.length === 0)

// the encoder stops: Mux tells the app, which takes the event off air and keeps the recording private
await mockPost(`/__mock/live/${stream.id}/idle`)
await a.goto(eventUrl)
await a.getByRole('button', { name: 'Create replay' }).waitFor({ timeout: 10000 })
check('encoder stop ends the event via webhook', true)
check('ending the event takes its lower third off air', (await onAir(`event=${eventId}`)).graphic === null)
check('ending removes the public playback id', (await mockState()).streams.find((x) => x.id === stream.id).playback_ids.every((x) => x.policy === 'signed'))
await a.getByRole('button', { name: 'Create replay' }).click()
await a.waitForURL(/\/admin\/videos\/[0-9a-f-]{36}\?created=1/)
check('ended event becomes a draft replay video', (await a.locator('#title').inputValue()) === EVENT)

// the logo can be stamped into new live streams by Mux; the website then draws no second logo
const setBurn = async (on) => {
  await a.goto(BASE + '/admin/on-air')
  await a.locator('input[name=burnLogo]').setChecked(on)
  await a.getByRole('button', { name: 'Save', exact: true }).click()
  await a.getByText('Viewers see the change').waitFor()
}
await setBurn(true)

// "go live automatically": the encoder connecting puts the event on air
await a.goto(BASE + '/admin/live')
await a.fill('#le-title', `${EVENT} auto`)
await a.fill('#le-start', '2030-01-02T10:00')
await a.check('input[name=autoLive]')
await a.getByRole('button', { name: 'Add to schedule' }).click()
await a.waitForURL(/\/admin\/live\/[0-9a-f-]{36}\?created=1/)
const autoUrl = a.url().split('?')[0]
const autoStream = (await mockState()).streams.at(-1)
await mockPost(`/__mock/live/${autoStream.id}/active`)
await a.goto(autoUrl)
await a.getByRole('button', { name: 'End stream' }).waitFor({ timeout: 10000 })
check('auto-live event goes on air when the encoder connects', true)
const stamp = autoStream.new_asset_settings.inputs?.[0]
check('a new stream is created with the logo stamped in, top right', stamp?.url.endsWith('/api/brand/stamp.png') && stamp.overlay_settings.horizontal_align === 'right' && stamp.overlay_settings.vertical_align === 'top')
check('Mux can fetch the logo image', (await anonCtx.request.get(stamp.url)).headers()['content-type'] === 'image/png')
const stampBytes = async () => (await (await anonCtx.request.get(stamp.url)).body()).toString('base64')
const builtInStamp = await stampBytes()
check('no second logo is drawn over a stamped stream', (await onAir(`event=${autoUrl.split('/').pop()}`)).logo === null)
await a.getByRole('button', { name: 'End stream' }).click()
await a.getByRole('button', { name: 'Resume live' }).waitFor()

await setBurn(false)

// a new logo can be uploaded without a release (D26); the browser turns any image into a clean PNG
const svg = (body, box = '0 0 400 100') => ({ name: 'new.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`) })
const logoSlot = a.getByTestId('brand-logo')
const symbolSlot = a.getByTestId('brand-symbol')
await a.goto(BASE + '/admin/on-air')
await a.setInputFiles('#brand-logo', { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<script>alert(1)</script>') })
await logoSlot.getByText('could not be read as an image').waitFor()
check('a file that is not an image is refused', (await logoSlot.getByRole('button', { name: 'Use this logo' }).count()) === 0)
await a.setInputFiles('#brand-logo', svg('<script>window.hacked=1</script><rect x="40" y="20" width="300" height="60" rx="30" fill="#0af"/>'))
await logoSlot.locator('.brand-img').waitFor()
check('the new logo is previewed before it is used', (await onAir('channel=1')).logo.image === null)
await a.screenshot({ path: `${OUT}/11f-admin-logo-upload.png`, fullPage: true })
await logoSlot.getByRole('button', { name: 'Use this logo' }).click()
await logoSlot.getByText('Logo replaced').waitFor()
await a.setInputFiles('#brand-symbol', svg('<circle cx="50" cy="50" r="40" fill="#fff"/>', '0 0 100 100'))
await symbolSlot.getByRole('button', { name: 'Use this symbol' }).click()
await symbolSlot.getByText('Symbol replaced').waitFor()
const newLogo = (await onAir('channel=1')).logo.image
check('the new logo goes on the picture, with empty edges cut off', newLogo && Math.abs(newLogo.width / newLogo.height - 5) < 0.1)
const logoFile = await anonCtx.request.get(BASE + newLogo.url)
check('the logo is served as a plain PNG that browsers keep', logoFile.headers()['content-type'] === 'image/png' && logoFile.headers()['cache-control'].includes('immutable') && (await logoFile.body()).subarray(1, 4).toString() === 'PNG')
await viewer.goto(BASE + '/tv')
check('the website header shows the new logo', await viewer.locator('header .brand-img').evaluate((i) => i.complete && i.naturalWidth > 0))
const newStamp = await stampBytes()
check('a stream prepared earlier gets the new logo when it goes live', newStamp !== builtInStamp && newStamp === (await logoFile.body()).toString('base64'))
check('unknown logo files are refused', (await anonCtx.request.get(BASE + '/api/brand/logo-../../etc.png')).status() === 404 && (await anonCtx.request.get(BASE + '/api/brand/other.png')).status() === 404)
await a.reload()
await logoSlot.getByRole('button', { name: 'Back to the built-in logo' }).click()
await logoSlot.getByText('the built-in one is back').waitFor()
await symbolSlot.getByRole('button', { name: 'Back to the built-in symbol' }).click()
await symbolSlot.getByText('the built-in one is back').waitFor()
check('going back to the built-in logo works', (await onAir('channel=1')).logo.image === null && (await stampBytes()) === builtInStamp)

await a.goto(BASE + '/admin/audit?action=moderation.approved')
check('audit records approval', await a.getByRole('cell', { name: 'Approved & published' }).first().isVisible())
await a.screenshot({ path: `${OUT}/12-admin-audit.png`, fullPage: true })

// validation: a draft needs a real title
await a.goto(BASE + '/admin/videos/new')
await a.fill('#title', 'ab')
await a.getByRole('button', { name: 'Create draft' }).click()
check('too-short draft rejected', await a.getByText('Please fix the highlighted fields.').waitFor({ timeout: 8000 }).then(() => true, () => false))

// ---------- RBAC: reporter ----------
const rep = await browser.newContext()
const r = await newPage(rep)
await r.goto(BASE + '/admin/login')
await r.fill('#email', 'reporter@eyemedia.local'); await r.fill('#password', PW)
await r.getByRole('button', { name: 'Sign in' }).click()
await r.waitForURL(BASE + '/admin')
check('reporter gets editor-access-required on queue', await r.getByText('Editor access required').isVisible())
await r.goto(BASE + '/admin/users')
check('reporter blocked from users page', await r.getByText('Administrator access required').isVisible())
await r.goto(BASE + '/admin/channel')
check('reporter cannot schedule the channel', await r.getByText('Ask an editor or media manager to schedule').isVisible())
await r.goto(BASE + '/admin/on-air')
check('reporter cannot manage on-air graphics', await r.getByText('Not available for your role').isVisible())
check('reporter nav hides audit', (await r.locator('.admin-nav a', { hasText: 'Audit' }).count()) === 0)
await r.screenshot({ path: `${OUT}/13-admin-reporter-restricted.png` })
const otherVideo = await r.goto(staffUrl)
check('reporter cannot open a colleague’s draft by its address', otherVideo.status() === 404 && !(await r.content()).includes(`Staff upload ${RUN}`))
await r.goto(BASE + '/admin/system')
check('reporter cannot open the system check', await r.getByText('Admins only').isVisible())
await r.goto(BASE + '/admin/audience')
check('reporter cannot see audience figures', await r.getByText('Ask an editor or media manager for channel audience figures.').isVisible())

// ---------- security: admin system check, sign-in throttling ----------
const adm = await newPage(await browser.newContext({ viewport: { width: 1366, height: 900 } }))
await adm.goto(BASE + '/admin/login')
await adm.fill('#email', 'admin@eyemedia.local'); await adm.fill('#password', PW)
await adm.getByRole('button', { name: 'Sign in' }).click()
await adm.waitForURL(BASE + '/admin')
await adm.goto(BASE + '/admin/system')
const sys = await adm.getByTestId('system-check').innerText()
check('admin sees the system check (no secret values)', sys.includes('Your address as the app sees it') && !sys.includes(process.env.IP_HASH_SECRET ?? 'ci-only-not-a-secret'))
await adm.screenshot({ path: `${OUT}/14-admin-system.png`, fullPage: true })
const adminCookie = (await adm.context().cookies()).find((c) => c.name.endsWith('eye_session'))
check('session cookie is HttpOnly and SameSite=Lax', Boolean(adminCookie?.httpOnly) && adminCookie?.sameSite === 'Lax')

const thr = await newPage(await browser.newContext())
await thr.goto(BASE + '/admin/login?next=//evil.example/x')
check('login page drops a foreign redirect target', (await thr.locator('input[name=next]').inputValue()) === '/admin')
let throttled = false
for (let i = 0; i < 6 && !throttled; i++) {
  await thr.fill('#email', 'nobody-throttle@eyemedia.local')
  await thr.fill('#password', `wrong-password-${i}`)
  await thr.getByRole('button', { name: 'Sign in' }).click()
  await thr.locator('.alert, [role=alert]').first().waitFor()
  await thr.waitForTimeout(300)
  throttled = (await thr.content()).includes('Too many sign-in attempts')
}
if (!throttled) throttled = await thr.getByText('Too many sign-in attempts').waitFor({ timeout: 5000 }).then(() => true, () => false)
check('repeated wrong passwords for one account are throttled', throttled)

// sign out
await r.getByRole('button', { name: 'Sign out' }).click()
await r.waitForURL(/\/admin\/login/)
await r.goto(BASE + '/admin/videos')
check('after sign-out admin is gated', r.url().includes('/admin/login'))

await browser.close()
console.log(results.join('\n'))
console.log(errors.length ? 'CONSOLE ERRORS:\n' + errors.join('\n') : 'No console errors')
const failed = results.filter((r) => r.startsWith('FAIL')).length + errors.length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
