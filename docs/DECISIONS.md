# Engineering decisions (Eye TV MVP)

Short records of the choices made while building. The architecture itself (Next.js public + admin, PCF v1.1.0 as the
target backend, Vite removed) was approved by the owner on 10 Oct 2026. See [ARCHITECTURE.md](ARCHITECTURE.md).

| # | Decision | Why |
|---|---|---|
| D1 | **One repo, `eye-media`, with Eye TV as the first module** under `/tv` | The SRS defines one platform with four pillars sharing identity, RBAC, moderation and media. Separate repos would duplicate that backbone. The routes match SRS §5. |
| D2 | **Next.js 16 (App Router) + TypeScript** for both the public site and admin. **Vite removed** (owner decision, 10 Oct 2026). | Server-rendered pages are fast on Nigerian mobile networks and good for SEO (NFR-02, FR-10). One deployable unit suits cPanel hosting. |
| D3 | **MySQL 8 / MariaDB 10.6+ via Drizzle ORM** | Owner requirement: cPanel hosting. Drizzle has no binary engine (unlike Prisma), so it runs anywhere Node runs. IDs are app-generated UUIDs and JSON is stored as TEXT, so the same schema works on MySQL and MariaDB. |
| D4 | **Deploy to cPanel “Setup Node.js App” on Node 22; the release zip is built in CI and uploaded by hand** | Shared hosts can't reliably build Next.js. The release is self-contained, with `server/` kept out of the app root because of how CloudLinux handles `node_modules`. Migrations run automatically on boot. Node 22 is the minimum: Node 20 reaches end-of-life in April 2026. |
| D5 | **YouTube as the only video/live provider for MVP** (`provider` column ready for more) | SRS §10 / FR-04: no custom streaming infrastructure. YouTube handles transcoding, CDN and live ingest for free. |
| D6 | **The YouTube stream key is never stored in Eye TV** | The prototype showed it in the admin. It's a broadcast secret that belongs in YouTube Studio or OBS; Eye TV only needs the public video id to embed. |
| D7 | **Citizen video links are not embedded publicly.** Staff re-upload approved footage to the Eye TV channel. | Third-party links are untrusted (malware, rights, takedowns). Approval requires an Eye TV YouTube video to be attached. |
| D8 | **Approval requires the full verification checklist; flag/reject require a note** | Enforces “open access + professional gatekeeping” on the server, not just in the UI. |
| D9 | **Submitter PII lives in its own table** and is shown only to roles with `submission.contact.view` | NFR-05: public queries can't leak it by accident. The e2e suite asserts this. |
| D10 | **Session auth built in** (argon2id, hashed session tokens in the DB, HttpOnly SameSite cookies) | Five staff roles don't justify an external IdP for MVP. The structure is ready for SSO or 2FA later. |
| D11 | **Strict CSP with per-request nonces**, privacy-enhanced YouTube embeds, click-to-play | Defence against XSS. No third-party requests until the viewer chooses to play. |
| D12 | **Styling in plain CSS with brand tokens** (ported from the prototype) | The Figma redesign is expected soon, so this keeps the swap cheap and avoids committing to a CSS framework the designer may not use. |
| D13 | **Staging at eyetv.paxofi.com, closed to search engines** (`SITE_INDEXING` off) | The same release later moves to the production domain with `SITE_INDEXING=true`. Staging can't be indexed and compete with the real site. |
| D14 | **Backend: PCF v1.1.0 is the target. Eye TV ships first with an interim Next.js server layer.** | Owner decision, 10 Oct 2026: keep momentum now and move to PCF once concluded. Pages only call query modules and server actions, so the backend can be swapped behind them. Plan in [ARCHITECTURE.md](ARCHITECTURE.md). |
| D15 | **Concurrent live broadcasts as `live_events`** (any number live at once), each mapped to its own YouTube Live broadcast and stream key, plus a public Live Schedule | Owner need: several locations and devices live simultaneously. YouTube supports multiple concurrent broadcasts per channel at no cost. Paid platforms (Mux, Cloudflare Stream, Amazon IVS) remain an option through the `provider` field when browser-based phone streaming, own branding or API automation is required. See [LIVE-STREAMING.md](LIVE-STREAMING.md). |

## Open items for the product owner / client (SRS §13)

- ~~Final editorial policy and privacy/consent wording~~ — approved by the owner (10 Oct 2026).
- Contributor terms and the data-retention period for submitter details.
- Production YouTube channel for Eye TV, plus who holds the channel credentials.
- Production domain. (cPanel with Node.js 22 is confirmed, and staging will be eyetv.paxofi.com.)
- Whether direct video upload (rather than links) is needed for MVP. That would need storage and a size policy.

## D16 — Mux for all video and live streaming (replaces YouTube)
**Decision:** Uploads, archive playback and live streams run on Mux; YouTube is no longer used for hosting.
**Why:** a YouTube takedown or account strike must not remove the platform's content; full control of the player; private-until-published media; per-event live streams with optional simulcast to YouTube/Facebook for reach.
**How:** unpublished media has only a *signed* playback id; a *public* id is added on publish / go-live and removed on unpublish / end. Private ids are never sent to public pages. Webhooks (HMAC-verified, de-duplicated) keep status in step. Stream keys are never stored.
**Trade-offs:** usage-based cost (delivery dominates at election scale); dependency on Mux availability; legacy YouTube/local rows are kept playable until migrated (phase 2 removes that code).
**Update (6 Dec 2026):** YouTube playback, thumbnails and embeds are removed, and the CSP no longer allows any YouTube host (`frame-src 'none'`). Old `youtube` rows stay in the database and show as *Video coming soon* until replaced; `eyetv:db-check` lists how many. Simulcasting a live stream *to* a YouTube channel through Mux is unaffected.

## D17 — Eye TV has no public submission; citizens report through Eye Report
**Decision (product owner):** Only Eye Media staff and reporters create reports on Eye TV. Citizen contributions belong to Eye Report alone. The public "Report a story" form, its page, the public upload endpoint and the citizen rate limits are removed; `/tv/submit` redirects to the home page.
**Reporters:** may sign in, create videos, upload from their device, and send their own drafts for review. They see only their own videos, cannot publish, feature, verify or moderate. Editors/moderators review and publish as before.
**Removed data:** the owner confirmed no earlier citizen data is needed, so migration 0006 deletes citizen-sourced videos, their reviews and uploads, drops the submitter-contacts table and the submitted-link column, and changes `videos.source` to `staff | eye_report`.
**EyeReport promotion:** approved EyeReport video reports are promoted to the Eye TV review queue by an editor or an approved integration (SRS FR-13). The hand-off is **automatic** (owner decision): when EyeReport approves a video report it calls `POST /api/integrations/eye-report` (HMAC-signed, idempotent by `externalId`, strict payload with no personal fields); Eye TV asks Mux to fetch the file privately and queues the video as pending for editor review. Nothing publishes without an Eye TV editor. See docs/EYE-REPORT-INTEGRATION.md.
**Supersedes:** D7 and D9 for new data (no new citizen links or submitter PII are collected).

**Callback (owner decision):** Eye TV reports publish / reject / unpublish decisions back to EyeReport (`video.published|rejected|unpublished`, HMAC-signed with `X-EyeTV-Signature`, no internal notes), through a database outbox with automatic retries (1 min doubling to 6 h, 12 attempts). A timer started in `src/instrumentation.ts` retries every minute, so no cron job is needed on cPanel.

## D18–D23 — Phase C close-out decisions (proposed 6 Dec 2026; the owner approves them as recommended)

### D18 — Rights and editorial wording: lawyer sign-off is a launch gate
**Decision:**
- The current wording stays on staging.
- Before production is opened to search engines (`SITE_INDEXING=true`), Eye Media's lawyer reviews and signs off:
  - the editorial policy page;
  - the broadcast clearance bases (`src/lib/rights.ts`: own production, licensed, public domain, contributor consent);
  - the rule that the channel only airs cleared, unexpired videos;
  - the privacy wording.
- Changes the lawyer asks for are wording changes, made in one small PR.

**Why:** this is legal judgement, not engineering. The software already enforces whatever the policy says (nothing airs without a clearance basis and a valid date).

### D19 — The content plan belongs to Eye Media editorial
**Decision:**
- Eye Media's senior editor (the *editor* role) owns the channel schedule.
- Paxofi supplies the tooling, training and support.
- Working rhythm:
  - next week's schedule is built by **Thursday 17:00**;
  - the fallback playlist always holds **at least 3 hours** of cleared, evergreen videos, so gaps never go silent;
  - live events take over the channel when they start (already built).

**Why:** the people who know what to air decide what airs. The 3-hour fallback keeps the channel on air even when a day is thinly planned.

### D20 — EyeReport hand-off: secrets and callback
**Decision:**
- Staging and production use **separate** shared secrets, each 64 random characters, generated by Paxofi.
- Secrets are shared with the EyeReport team only through a password manager or a one-time secret link, never by email or chat.
- Secrets are replaced at once if exposed, and otherwise once a year.
- The **EyeReport team supplies the callback URL** for each environment. It must use HTTPS and check the `X-EyeTV-Signature` signature. Until a URL is set, decisions wait in the outbox and are sent once it is configured. Nothing is lost.

**Why:** each side owns its own endpoint. Separate secrets mean a staging leak cannot touch production.

### D21 — Old local-file upload code: remove before production
**Decision:** remove the pre-Mux local-file playback (`/media/[id]`, `MEDIA_DIR`) before production launch, **if** `eyetv:db-check` on staging shows *old file uploads (before Mux): 0*.

**Why:** production starts with a fresh database, so it can never have such files. Removing the code also removes the file-serving route and the need to back up `MEDIA_DIR`.

### D22 — Rejected videos are deleted after 90 days
**Decision:**
- A video still **rejected 90 days after its rejection** is deleted automatically: the database row, its moderation reviews and its Mux asset.
- The **audit log entry is kept** (who rejected it, when, and the note).
- Within the 90 days a reporter can revise the video and send it for review again, as today.
- EyeReport-sourced videos follow the same rule. EyeReport was already told about the rejection when it happened.
- A daily job runs inside the app (like the EyeReport outbox), so cPanel needs no cron job.

**Why:**
- It limits storage and Mux cost.
- It limits how long footage that may show people or sensitive scenes is kept.
- 90 days still allows appeals and corrections.

**Status:** built (Dec 2026). The job runs 5 minutes after the app starts and then every 6 hours. Each deletion appears in *Audit & History* as *Deleted (rejected, retention period over)*, by *Eye TV (automatic clean-up)*. If Mux can't delete the media at that moment, the video is kept and tried again next time.

### D23 — Capacity for the 2027 election
**Decision:**
1. **Move production off shared hosting to a VPS** (starting point: 4 vCPU, 8 GB RAM, Node 22 and MySQL 8) **at least 4 weeks before the first election day**. The release runs unchanged there (`node app.js` behind Nginx). Run it as one app process, raising `DB_POOL_SIZE` within the database's connection limit.
2. **Put Cloudflare (free plan) in front** of production:
   - add a Cache Rule for `/api/channel/now` that respects the origin's cache headers;
   - set `TRUSTED_IP_HEADER=cf-connecting-ip`;
   - confirm with *Admin → System check*.
3. **Load-test production before the first big night** with `npm run load:check`. Step up 10 → 30 → 100 viewers outside busy hours and keep the results.
4. **Mux budget:**
   - set a spending alert in the Mux dashboard;
   - estimate cost from the *Channel audience* figures (total watching time), which are now measured;
   - ask Mux for a quote if the expected audience is large.
5. **Big-night runbook:**
   - the schedule and fallback are finished the day before, with no schedule edits during the peak;
   - a named on-call person from Paxofi and one from Eye Media;
   - live events are tested on the morning of the day;
   - *System check*, `eyetv:db-check` and `npm run security:check` all pass that morning.

**Why:** shared hosting caps CPU and concurrent requests, which supports a few thousand people watching at once (see the *Caching and load guide*). A VPS behind Cloudflare carries far more for a modest monthly cost, and video delivery is Mux's job either way.

## D24–D25 — Redesign and on-air graphics (approved by the owner, 24 Dec 2026)

### D24 — Logo and lower thirds are drawn over the player
**Decision:**
- Style **Studio** (dark panel, logo in a red block) for every lower third. Logo **top right**, full colour.
- The website draws them over the player, on the channel and on live event pages. The video itself is not changed, so wording can be corrected at once.
- On the channel, *Now playing* and *Up next* appear by themselves when a programme starts. Names, headlines and breaking news are shown by staff. The channel's own lower third wins over a live event's.
- The website draws no logo or lower thirds over videos in the archive.
- Viewers ask for changes about every 5 seconds. The interval stretches up to 30 seconds as the audience grows, so shared hosting is not overloaded.
- iPhones hide anything drawn over a full-screen video. A **Fill screen** button there enlarges the picture with its graphics inside the page.

**Logo stamped into live streams (Mux): approved by the owner, 24 Dec 2026.** It shows in iPhone full screen too, and stays in the recording for good, so recordings of live events in the archive carry the logo.
- The setting ships switched off. Staff turn it on in *On-air graphics → Stamp it into new live streams*, and check it on a trial event first, because it has only been tested against a stand-in for Mux.
- It applies to streams created after it is turned on.
- If Mux refuses the logo, creating the stream shows an error. Untick the setting and create the stream again; the website then draws the logo as before.

### D25 — New look for every Eye TV screen
**Decision:** the viewer site is always dark, with a phone menu bar at the bottom. The staff area follows the device's light or dark setting, with a grouped menu. Addresses, permissions and data are unchanged.

### D26 — Staff can replace the logo without a release (owner's request, 24 Dec 2026)
**Decision:** *On-air graphics → Change the logo* takes a **main logo** and a **small symbol** (admins, editors and media managers).
- The browser turns the chosen file into a clean PNG; the original file is never stored. The server accepts only a well-formed PNG.
- Images are kept in the database, so they survive a new release and are in the database backup.
- Mux always fetches the stamp from one fixed address (`/api/brand/stamp.png`), so an event prepared earlier gets the current logo when it goes live. Recordings keep the logo they were made with.
- Not covered: the small icon in the browser tab, the words *Eye TV* in text, and the separate EyeReport site. These need a release.

### D27 — Programmes and a daily timetable (approved by the owner, 29 Dec 2026)
**Decision:** Eye TV has 13 programmes and one timetable of 27 slots that repeats every day, from 06:00 for 24 hours. Staff can change both in the admin area.
- A slot has only a start time and runs until the next one starts, so gaps and overlaps cannot happen.
- *Fill the day* places the newest episode that hasn't aired, or repeats an earlier one. It never changes what is already placed.
- **News is never filled automatically**, so an old bulletin cannot go out by mistake. Staff choose each one.
- The guide shows the whole timetable for today and the days ahead. Days that are over list only what was scheduled.

**The owner's answers (29 Dec 2026). Nothing had to change in the app:**
- World Discovery (19:20), EYE Entertainment (21:30) and Beyond Limits (22:30) repeat their daytime episode in the evening.
- Weekends use the same timetable for now. The owner expects to add some weekend programmes later; a separate weekend timetable needs a new release.
- Around the World is described as "International stories, cultures and places".
- Business 360 covers finance, business, entrepreneurship and investment, as its description says. The 11:45 "Business 360 / Feature" slot is treated as a short Business 360.
- The cut-off note about news headlines and continuity is to be ignored. The 20:50 "Programme continuity" slot is in the owner's timetable, so it stays and plays the fallback videos.
