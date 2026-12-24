/**
 * Fills a LOCAL database with realistic demo content, for design previews only (scripts/preview-shots.mjs).
 * Refuses to run unless DATABASE_URL points at this machine. Never run it on cPanel.
 *
 *   DATABASE_URL=mysql://u:p@127.0.0.1:3307/preview STORAGE_DIR=.preview-storage node scripts/preview-seed.mjs
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import mysql from 'mysql2/promise'
import { chromium } from 'playwright'

const url = process.env.DATABASE_URL ?? ''
if (!/^mysql:\/\/[^@]+@(127\.0\.0\.1|localhost)(:\d+)?\//.test(url)) {
  console.error('preview-seed: DATABASE_URL must be a local database (127.0.0.1 or localhost). Nothing done.')
  process.exit(1)
}
const STORAGE = path.resolve(process.env.STORAGE_DIR || '.preview-storage')
const db = await mysql.createConnection(url)
const q = (sql, args = []) => db.query(sql, args).then((r) => r[0])
const DAY = 86_400_000
const ago = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 3_600_000)
const sha = (v) => createHash('sha256').update(v).digest('hex')

// ---------------------------------------------------------------- photos: simple painted street scenes
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const pg = await browser.newPage()
async function paint(scene, seed) {
  return pg.evaluate(
    ({ scene, seed }) => {
      const c = document.createElement('canvas')
      c.width = 1280
      c.height = 860
      const g = c.getContext('2d')
      let s = seed
      const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
      const sky = g.createLinearGradient(0, 0, 0, 520)
      const skies = { day: ['#8fb8de', '#dfe9f2'], dusk: ['#3d4a6b', '#e0a16b'], grey: ['#9aa3ab', '#d5d8da'], rain: ['#5d6670', '#a9b0b6'] }
      const [a, b] = skies[scene.sky]
      sky.addColorStop(0, a)
      sky.addColorStop(1, b)
      g.fillStyle = sky
      g.fillRect(0, 0, 1280, 860)
      for (let i = 0; i < 14; i++) {
        const w = 60 + rnd() * 140
        const h = 120 + rnd() * 260
        const x = i * 95 - 20 + rnd() * 30
        g.fillStyle = ['#8b6d52', '#a58a6a', '#6f6a62', '#c2b59b', '#7d5a44', '#b9a27c'][Math.floor(rnd() * 6)]
        g.fillRect(x, 520 - h, w, h)
        g.fillStyle = 'rgba(30,30,30,0.35)'
        for (let y = 520 - h + 18; y < 500; y += 34) for (let xx = x + 10; xx < x + w - 16; xx += 26) g.fillRect(xx, y, 12, 16)
      }
      g.fillStyle = scene.ground
      g.beginPath()
      g.moveTo(0, 520)
      g.lineTo(1280, 520)
      g.lineTo(1280, 860)
      g.lineTo(0, 860)
      g.fill()
      g.fillStyle = 'rgba(255,255,255,0.75)'
      for (let x = 40; x < 1280; x += 140) g.fillRect(x, 690, 70, 8)
      if (scene.water) {
        g.fillStyle = 'rgba(70,95,90,0.85)'
        g.beginPath()
        g.ellipse(640, 720, 520, 110, 0, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = 'rgba(255,255,255,0.18)'
        for (let i = 0; i < 30; i++) g.fillRect(200 + rnd() * 880, 650 + rnd() * 140, 40 + rnd() * 60, 3)
      }
      if (scene.pothole) {
        g.fillStyle = '#2b2622'
        g.beginPath()
        g.ellipse(560, 740, 210, 70, 0.1, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = 'rgba(90,110,120,0.7)'
        g.beginPath()
        g.ellipse(560, 745, 150, 40, 0.1, 0, Math.PI * 2)
        g.fill()
      }
      if (scene.waste) {
        for (let i = 0; i < 90; i++) {
          g.fillStyle = ['#2f6b3a', '#d8d2c2', '#3a3a3a', '#b8432f', '#e3b23c', '#4b6fa8'][Math.floor(rnd() * 6)]
          g.beginPath()
          g.arc(200 + rnd() * 600, 560 + rnd() * 180, 8 + rnd() * 26, 0, Math.PI * 2)
          g.fill()
        }
      }
      if (scene.cars) {
        for (let i = 0; i < scene.cars; i++) {
          const x = 30 + i * (1200 / scene.cars) + rnd() * 30
          const y = 600 + (i % 2) * 90
          g.fillStyle = ['#e3b23c', '#c7362b', '#f0f0f0', '#2f4f7a', '#1d1d1d'][Math.floor(rnd() * 5)]
          g.fillRect(x, y, 150, 56)
          g.fillRect(x + 25, y - 32, 95, 34)
          g.fillStyle = '#111'
          g.beginPath()
          g.arc(x + 32, y + 58, 15, 0, Math.PI * 2)
          g.arc(x + 118, y + 58, 15, 0, Math.PI * 2)
          g.fill()
        }
      }
      if (scene.pole) {
        g.fillStyle = '#3b3b3b'
        g.save()
        g.translate(900, 560)
        g.rotate(scene.pole)
        g.fillRect(-9, -420, 18, 420)
        g.fillRect(-90, -410, 180, 10)
        g.restore()
      }
      const v = g.createRadialGradient(640, 430, 300, 640, 430, 900)
      v.addColorStop(0, 'rgba(0,0,0,0)')
      v.addColorStop(1, 'rgba(0,0,0,0.35)')
      g.fillStyle = v
      g.fillRect(0, 0, 1280, 860)
      return c.toDataURL('image/jpeg', 0.82)
    },
    { scene, seed },
  )
}
async function photo(scene, seed, at) {
  const id = randomUUID()
  const key = `photos/${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, '0')}/${id}.jpg`
  const file = path.join(STORAGE, key)
  mkdirSync(path.dirname(file), { recursive: true })
  const data = await paint(scene, seed)
  const buf = Buffer.from(data.split(',')[1], 'base64')
  writeFileSync(file, buf)
  return { id, key, size: buf.length }
}

// ---------------------------------------------------------------- reset demo rows
for (const t of ['eyetv_handoffs', 'report_messages', 'report_media', 'project_updates', 'projects', 'council_ratings', 'council_facts', 'reports', 'citizen_sessions', 'citizen_codes', 'staff_sessions', 'audit_log', 'citizens', 'staff_users', 'site_settings'])
  await q(`DELETE FROM ${t}`)

const cats = Object.fromEntries((await q('SELECT id, slug FROM report_categories')).map((r) => [r.slug, r.id]))
if (!cats['traffic-transport']) {
  console.error('preview-seed: run the migrations first (npx tsx scripts/migrate.ts).')
  process.exit(1)
}

// ---------------------------------------------------------------- people
const people = []
const NAMES = ['Adaeze Okafor', 'Tunde Bakare', 'Hauwa Musa', 'Chinedu Eze', 'Funmi Adeyemi', 'Ibrahim Sani', 'Grace Effiong', 'Kelechi Nwosu', 'Aisha Bello', 'Segun Ojo', 'Ngozi Obi', 'Yusuf Lawal', 'Bisi Alabi', 'Emeka Udo']
for (const [i, name] of NAMES.entries()) {
  const id = randomUUID()
  people.push({ id, name })
  await q('INSERT INTO citizens (id, name, phone, email, email_verified_at, terms_version, terms_accepted_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', [
    id, name, `+23480300${String(i).padStart(5, '0')}`, `${name.toLowerCase().replace(/\W+/g, '.')}@example.com`, ago(90 - i), '2026-12-draft', ago(90 - i), ago(90 - i), ago(90 - i),
  ])
}
const me = people[0]
const staffId = randomUUID()
await q('INSERT INTO staff_users (id, email, name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,0,?,?)', [staffId, 'ngozi.bello@eyemedia.ng', 'Ngozi Bello', 'preview-not-a-password', 'admin', ago(120), ago(120)])
const modId = randomUUID()
await q('INSERT INTO staff_users (id, email, name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,0,?,?)', [modId, 'tayo.adams@eyemedia.ng', 'Tayo Adams', 'preview-not-a-password', 'moderator', ago(60), ago(60)])

// ---------------------------------------------------------------- reports
const REPORTS = [
  ['ER-7K4P2Q', 0, 'environment', 'Blocked drain flooding Ojuelegba road', 'After two hours of rain the main drain by the bus stop overflowed again. Water is knee-deep and buses are turning back. The drain has been blocked with refuse for weeks.', 'Lagos', 'surulere', 'Ojuelegba', 'published', 1, { sky: 'rain', ground: '#4d4a45', water: true, cars: 3 }],
  ['ER-3HQ8ZD', 1, 'traffic-transport', 'Trailer breakdown causing gridlock on Ikorodu Road', 'A trailer broke down on the inbound lane near Anthony. Traffic is backed up past Maryland and there is no sign of LASTMA yet.', 'Lagos', 'kosofe', 'Anthony', 'forwarded', 2, { sky: 'day', ground: '#555049', cars: 7 }],
  ['ER-M2N6TX', 2, 'infrastructure', 'Deep pothole on Bode Thomas Street', 'A pothole about two metres wide has opened by the junction with Adelabu. Two motorcycles fell into it this week.', 'Lagos', 'surulere', 'Bode Thomas', 'resolved', 9, { sky: 'day', ground: '#605a50', pothole: true, cars: 1 }],
  ['ER-Q9W4LK', 3, 'public-safety', 'Streetlights out along Allen Avenue for a week', 'Every streetlight between the roundabout and Opebi has been off for seven nights. Shop owners say there have been two robberies.', 'Lagos', 'ikeja', 'Allen Avenue', 'published', 3, { sky: 'dusk', ground: '#3d3a36', pole: 0.0, cars: 2 }],
  ['ER-8TB3RV', 4, 'environment', 'Refuse heap at Mile 12 market entrance', 'Waste has not been collected for nearly three weeks. The heap now blocks part of the road into the market and smells badly in the heat.', 'Lagos', 'kosofe', 'Mile 12', 'published', 4, { sky: 'grey', ground: '#6a6258', waste: true }],
  ['ER-5ZC7HN', 5, 'emergency-accident', 'Fallen electricity pole on Trans-Amadi road', 'Strong wind brought down a pole near the Slaughter junction. Live wires are lying across the road. People are directing traffic themselves.', 'Rivers', 'port-harcourt', 'Trans-Amadi', 'published', 1, { sky: 'grey', ground: '#57524b', pole: 0.9, cars: 2 }],
  ['ER-D4F1JS', 6, 'public-services', 'Primary health centre closed on weekdays', 'The PHC in Gwarinpa 2nd Avenue has been locked every weekday this month. Mothers bringing babies for immunisation are being turned away.', 'FCT (Abuja)', 'abuja-municipal', 'Gwarinpa', 'published', 6, { sky: 'day', ground: '#8a8070' }],
  ['ER-K6V2PB', 7, 'community-news', 'Youths clear drainage on Ago Palace Way', 'About forty young people from the community spent Saturday clearing the drains before the rains. Residents provided food and water.', 'Lagos', 'oshodi-isolo', 'Ago Palace Way', 'published', 8, { sky: 'day', ground: '#625b51', waste: true }],
  ['ER-W3R9GM', 8, 'traffic-transport', 'Traffic lights not working at Wuse junction', 'The lights at the Wuse market junction have been off since Monday. Drivers are fighting over right of way at rush hour.', 'FCT (Abuja)', 'abuja-municipal', 'Wuse', 'published', 2, { sky: 'day', ground: '#5d574f', cars: 6 }],
  ['ER-B7H5NC', 9, 'infrastructure', 'Collapsed culvert cuts off Ogbomoso road', 'The culvert near the Akinyele junction collapsed after the storm. Cars cannot pass; only motorcycles are crossing on planks.', 'Oyo', 'akinyele', 'Moniya', 'published', 5, { sky: 'rain', ground: '#6b5f4f', water: true }],
  ['ER-T1L8QF', 10, 'public-safety', 'Abandoned building used as hideout', 'An uncompleted building on Coker Road is being used at night by people who harass passers-by. Residents are afraid to walk home.', 'Lagos', 'surulere', 'Coker', 'published', 11, { sky: 'dusk', ground: '#4a4640' }],
  ['ER-G5X2YA', 0, 'infrastructure', 'No water from public borehole for a month', 'The borehole at Aguda has not pumped water since the generator was taken for repairs. Families are buying water from vendors.', 'Lagos', 'surulere', 'Aguda', 'under_review', 1, { sky: 'day', ground: '#7a7163' }],
  ['ER-R4J7DE', 0, 'traffic-transport', 'Danfo drivers blocking bus stop at Stadium', 'Commercial buses park across the BRT stop at Stadium every evening, forcing passengers into the road.', 'Lagos', 'surulere', 'Stadium', 'needs_info', 0, { sky: 'dusk', ground: '#4f4a43', cars: 5 }],
  ['ER-P6N1UH', 0, 'environment', 'Burning of refuse near school', 'Refuse is set on fire every morning next to the primary school on Lawanson road. Children are coughing in class.', 'Lagos', 'surulere', 'Lawanson', 'submitted', 0, { sky: 'grey', ground: '#6a6258', waste: true }],
  ['ER-C8Z3MW', 0, 'other', 'Noise from church loudspeakers at night', 'Loudspeakers play until 2 a.m. every night.', 'Lagos', 'surulere', 'Itire', 'rejected', 20, null],
  ['ER-H2Q9VT', 12, 'vote-buying', 'Cash handed out near polling unit 014', 'During the council by-election, men in party caps were handing out envelopes to voters in the queue at polling unit 014.', 'Kano', 'kano-municipal', 'Kofar Mata', 'published', 14, { sky: 'day', ground: '#a08f74' }],
]
const refs = {}
for (const [i, [reference, who, cat, title, description, state, council, area, status, daysAgo, scene]] of REPORTS.entries()) {
  const id = randomUUID()
  refs[reference] = id
  const created = ago(daysAgo + 1, i)
  const reviewed = ['submitted'].includes(status) ? null : ago(daysAgo, i)
  await q(
    `INSERT INTO reports (id, reference, citizen_id, category_id, title, description, occurred_at, state, council, area, location_text, latitude, longitude, location_accuracy_m, show_name, status, status_message, reviewer_id, reviewed_at, agency, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id, reference, people[who].id, cats[cat], title, description, ago(daysAgo + 1, i + 3), state, council, area, `${area}, near the main junction`,
      state === 'Lagos' ? 6.5 + (i % 5) * 0.02 : null, state === 'Lagos' ? 3.35 + (i % 4) * 0.03 : null, state === 'Lagos' ? 40 : null, i % 3 === 0,
      status,
      status === 'needs_info' ? 'Please tell us the exact bus stop and the time of day this usually happens.' : status === 'rejected' ? 'This is a private dispute rather than a community report, so we did not publish it.' : status === 'resolved' ? 'The local government filled the pothole on Tuesday.' : null,
      reviewed ? staffId : null, reviewed, status === 'forwarded' ? 'LASTMA' : null, created, reviewed ?? created,
    ],
  )
  if (scene) {
    const n = i % 3 === 0 ? 3 : i % 2 === 0 ? 2 : 1
    for (let k = 0; k < n; k++) {
      const p = await photo(scene, 17 + i * 7 + k * 101, created)
      await q('INSERT INTO report_media (id, citizen_id, report_id, kind, storage_key, mime_type, byte_size, sort_order, created_at) VALUES (?,?,?,?,?,?,?,?,?)', [p.id, people[who].id, id, 'photo', p.key, 'image/jpeg', p.size, k, created])
    }
  }
}
const msg = (reference, author, body, daysAgo, internal = false) =>
  q('INSERT INTO report_messages (id, report_id, author, staff_id, staff_name, internal, body, created_at) VALUES (?,?,?,?,?,?,?,?)', [
    randomUUID(), refs[reference], author, author === 'staff' ? staffId : null, author === 'staff' ? 'Ngozi Bello' : null, internal, body, ago(daysAgo),
  ])
await msg('ER-R4J7DE', 'staff', 'Please tell us the exact bus stop and the time of day this usually happens.', 0.2)
await msg('ER-7K4P2Q', 'staff', 'Called the reporter; a second resident confirmed the flooding.', 1.2, true)
await msg('ER-G5X2YA', 'staff', 'Checking with the LGA water unit before publishing.', 0.5, true)
await q('INSERT INTO eyetv_handoffs (id, report_id, media_id, status, attempts, next_attempt_at, eyetv_video_id, eyetv_url, decided_at, requested_by_id, requested_by_name, created_at, updated_at) SELECT ?, ?, id, ?, 1, NOW(), ?, ?, NOW(), ?, ?, NOW(), NOW() FROM report_media WHERE report_id = ? LIMIT 1', [
  randomUUID(), refs['ER-7K4P2Q'], 'published', 'v-demo', 'https://webtv.eyemedia.ng/tv/blocked-drain-ojuelegba-ab12c', staffId, 'Ngozi Bello', refs['ER-7K4P2Q'],
])

// ---------------------------------------------------------------- projects
const PROJECTS = [
  ['PJ-4K8M2Q', 'Lagos', 'surulere', 'Resurfacing of Adelabu Street', 'road', 'Adelabu Street from Bode Thomas to Ogunlana Drive', 'Asphalt resurfacing and new kerbs along the full length of Adelabu Street.', 'Sample Contractor Ltd', '₦480 million', '2026-03', 'Signboard at the Bode Thomas junction', 'ongoing', [['ongoing', 'Asphalt laid on the first half; work stops at the church.', 40], ['ongoing', 'Machines on site, kerbs being replaced.', 12]]],
  ['PJ-9T3V6B', 'Lagos', 'surulere', 'Aguda primary health centre renovation', 'clinic', 'Aguda, beside the community hall', 'Renovation of the PHC with a new maternity ward and solar power.', null, null, '2025-10', null, 'stalled', [['stalled', 'No workers on site for two months; roof half done.', 9]]],
  ['PJ-2H7N5C', 'Lagos', 'ikeja', 'Solar borehole at Computer Village', 'borehole', 'Otigba Street, Computer Village', 'Solar-powered borehole with two overhead tanks for traders.', 'AquaWorks Nigeria', '₦38 million', '2026-01', 'Plaque on the tank stand', 'completed', [['completed', 'Borehole working; taps open 7 a.m. to 7 p.m.', 5]]],
  ['PJ-6R1Q8D', 'Lagos', 'kosofe', 'Mile 12 drainage channel', 'drainage', 'Along the Mile 12 – Ikorodu Road service lane', 'Concrete drainage channel to stop flooding at the market.', null, null, null, null, 'abandoned', [['abandoned', 'Trench dug last year and left open; now full of refuse.', 20]]],
  ['PJ-1M5X9E', 'FCT (Abuja)', 'abuja-municipal', 'Gwarinpa market stalls', 'market', 'Gwarinpa 3rd Avenue market', '200 new lock-up stalls and a car park.', null, null, '2026-06', null, 'no_work', [['no_work', 'Site cleared, no building work yet.', 3]]],
]
for (const [i, [reference, state, council, title, type, locationText, description, contractor, budget, startedOn, source, progress, updates]] of PROJECTS.entries()) {
  const id = randomUUID()
  await q(
    `INSERT INTO projects (id, reference, citizen_id, state, council, title, type, location_text, description, contractor, budget, started_on, source, review, reviewer_id, reviewed_at, progress, progress_at, published_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, reference, people[i + 1].id, state, council, title, type, locationText, description, contractor, budget, startedOn, source, 'published', staffId, ago(updates[0][2]), progress, ago(updates.at(-1)[2]), ago(updates[0][2]), ago(updates[0][2] + 2), ago(updates.at(-1)[2])],
  )
  for (const [k, [p, note, d]] of updates.entries()) {
    const uid = randomUUID()
    await q('INSERT INTO project_updates (id, project_id, citizen_id, progress, note, observed_at, review, reviewer_id, reviewed_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [uid, id, people[i + 1 + k].id, p, note, ago(d + 1), 'approved', staffId, ago(d), ago(d + 1)])
    const ph = await photo({ sky: 'day', ground: '#6b6356', pothole: type === 'road', waste: type === 'drainage', cars: type === 'road' ? 2 : 0 }, 900 + i * 13 + k, ago(d))
    await q('INSERT INTO report_media (id, citizen_id, project_update_id, kind, storage_key, mime_type, byte_size, created_at) VALUES (?,?,?,?,?,?,?,?)', [ph.id, people[i + 1 + k].id, uid, 'photo', ph.key, 'image/jpeg', ph.size, ago(d)])
  }
}
// One waiting for review
{
  const id = randomUUID()
  await q(`INSERT INTO projects (id, reference, citizen_id, state, council, title, type, location_text, description, review, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [id, 'PJ-8D2K4F', me.id, 'Lagos', 'surulere', 'New classroom block at Itire Primary School', 'school', 'Itire Primary School', 'Two-storey classroom block promised in the 2026 budget.', 'pending', ago(1), ago(1)])
  await q('INSERT INTO project_updates (id, project_id, citizen_id, progress, note, observed_at, created_at) VALUES (?,?,?,?,?,?,?)', [randomUUID(), id, me.id, 'ongoing', 'Foundation laid; blocks on site.', ago(2), ago(1)])
}

// ---------------------------------------------------------------- council figures
const fact = (state, council, kind, value, period, asOf, source) =>
  q('INSERT INTO council_facts (id, state, council, kind, value, period, as_of, source, created_by_id, created_by_name, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [randomUUID(), state, council, kind, value, period, asOf, source, staffId, 'Ngozi Bello', ago(10)])
for (const [council, chair, pop] of [['surulere', 'Hon. Sample Chairman A', '715,600'], ['ikeja', 'Hon. Sample Chairman B', '470,300'], ['kosofe', 'Hon. Sample Chairman C', '934,600']]) {
  await fact('Lagos', council, 'chairman', chair, null, '2025-07-14', 'Lagos State Independent Electoral Commission, 2025 results')
  await fact('Lagos', council, 'population', String(pop).replace(/\D/g, ''), null, '2022-01-01', 'National Population Commission projection, 2022')
  for (const [m, v] of [['2026-09', '₦1.21bn'], ['2026-10', '₦1.18bn'], ['2026-11', '₦1.26bn']]) await fact('Lagos', council, 'allocation', v, m, `${m}-28`, `FAAC distribution report, ${m}`)
}

// ---------------------------------------------------------------- ratings (this month and last), above the threshold of 10
const month = (d) => d.toISOString().slice(0, 7)
const COMMENTS = ['Roads are better than last year but drainage is still poor.', 'The PHC is often closed. Waste is collected on time though.', 'No streetlights on our street for months.', 'Market levies are too high and nothing changes.']
for (const [council, base] of [['surulere', 3], ['ikeja', 4], ['kosofe', 2]]) {
  for (const [k, p] of people.entries()) {
    if (k >= 12) break
    const v = (o) => Math.max(1, Math.min(5, base + ((k + o) % 3) - 1))
    for (const m of [month(new Date()), month(ago(32))]) {
      await q(
        `INSERT INTO council_ratings (id, citizen_id, state, council, month, infrastructure, health, water, education, sanitation, agriculture, economy, registration, governance, comment, comment_status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [randomUUID(), p.id, 'Lagos', council, m, v(0), v(1), v(2), v(1), v(0), null, v(2), v(1), v(0), k < 4 ? COMMENTS[k] : null, k < 3 ? 'approved' : k === 3 ? 'pending' : 'none', ago(k % 10), ago(k % 10)],
      )
    }
  }
}

// ---------------------------------------------------------------- settings, activity, sessions for the screenshots
for (const [key, value] of [['ratings_mode', 'public'], ['projects_mode', 'public'], ['rating_threshold', '10']]) await q('INSERT INTO site_settings (`key`, value, updated_at, updated_by) VALUES (?,?,NOW(),?)', [key, value, 'Ngozi Bello'])
for (const [action, label, d] of [['report.publish', 'ER-7K4P2Q Blocked drain flooding Ojuelegba road', 1], ['report.forward', 'ER-3HQ8ZD Trailer breakdown causing gridlock', 2], ['project.published', 'PJ-4K8M2Q Resurfacing of Adelabu Street', 3], ['directory.fact_added', 'Surulere LGA, Lagos', 10], ['auth.login', null, 0.1]])
  await q('INSERT INTO audit_log (id, actor_id, actor_name, action, target_type, target_id, target_label, created_at) VALUES (?,?,?,?,?,?,?,?)', [randomUUID(), staffId, 'Ngozi Bello', action, action.split('.')[0] === 'directory' ? 'council' : action.split('.')[0] === 'auth' ? 'auth' : action.split('.')[0], null, label, ago(d)])
const citizenToken = 'preview-citizen-' + randomUUID()
const staffToken = 'preview-staff-' + randomUUID()
await q('INSERT INTO citizen_sessions (id, citizen_id, expires_at, created_at) VALUES (?,?,?,NOW())', [sha(citizenToken), me.id, new Date(Date.now() + 7 * DAY)])
await q('INSERT INTO staff_sessions (id, staff_id, expires_at, created_at) VALUES (?,?,?,NOW())', [sha(staffToken), staffId, new Date(Date.now() + DAY)])
writeFileSync(path.join(STORAGE, 'preview-sessions.json'), JSON.stringify({ citizenToken, staffToken }))

await browser.close()
await db.end()
console.log(`Preview content ready: ${REPORTS.length} reports, ${PROJECTS.length + 1} projects, ratings for 3 councils. Photos in ${STORAGE}.`)
