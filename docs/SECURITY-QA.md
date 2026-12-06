# Eye TV — security and QA guide (Phase C4)

## 1. How the site is protected

| Area | Protection |
|---|---|
| Staff sign-in | Argon2 password hashes. Sessions are random tokens stored only as SHA-256 hashes, in an HttpOnly, SameSite=Lax cookie (`__Host-` and Secure over HTTPS), valid 12 h. Deactivated staff are signed out at once. |
| Password guessing | 5 tries per account and 20 per address per 15 minutes, plus a ceiling of 300 tries for the whole site. Same answer and timing whether or not the email exists. |
| Permissions | Every admin page and every action checks the role on the server (`src/lib/rbac.ts`). Reporters see and change only their own drafts. |
| Forged requests | Server actions are checked by Next.js (origin must match). JSON endpoints refuse other sites (`Origin` check). Webhooks from Mux and EyeReport need a valid signature (HMAC, with a time limit). |
| Browser hardening | A strict Content Security Policy with a new nonce per response (no inline or injected scripts), no framing, `nosniff`, a strict referrer policy, camera, microphone and location turned off, HSTS over HTTPS. |
| Private media | Unpublished and channel-only videos have only signed Mux playback ids. Public pages never contain them (checked by the tests). Channel passes expire soon after the programme. |
| Personal data | Visitor addresses are stored only as salted hashes, for rate limiting. Audience figures are counts only. EyeReport hand-offs refuse citizen details. Rejected videos and their media are deleted 90 days after rejection; the audit entry is kept (D22). |
| Staff area | Never cached (`no-store`), never indexed, and signed-out visitors are sent to the login page. Staging is closed to search engines. |
| Files | Only the app's pages are served: configuration, logs, source and migrations are not reachable (checked against staging). |
| Dependencies | `npm audit` (production packages): no known vulnerabilities on 6 Dec 2026. |

## 2. Changes made in this review
1. **Visitor address for rate limits.**
   - **Before:** the app trusted the first `X-Forwarded-For` entry and Cloudflare's header. A visitor can forge both, which let someone bypass the per-address sign-in limit (the per-account limit still held).
   - **Now:** the app uses the address added by the server in front of it. It trusts Cloudflare's header only when `TRUSTED_IP_HEADER=cf-connecting-ip` is set, which is for production behind Cloudflare.
2. **Overall sign-in ceiling.** 300 attempts in 15 minutes for the whole site. This stops password spraying from many forged addresses, and limits the CPU spent on password hashing.
3. **Login page.** It no longer carries a foreign "return to" address into the form. Sign-in already refused it; this is extra safety.
4. **Admin → System check** (admins only). It shows the address the app sees for you and where it comes from, whether HTTPS and the secrets are set (never their values), the Node version and the database pool size.

## 3. Automated tests
- **Unit tests** (`npm test`): roles and permissions, the address rules, the "return to" rule, webhook signatures, playback tokens, the channel engine, caching and audience counting.
- **End-to-end** (`npm run test:e2e`, in CI on every pull request). It runs the whole site in a browser: reporter, editor and admin journeys, moderation, publishing, live events, the channel and Mux, plus these security checks:
  - permission checks for each role, including a reporter opening a colleague's draft by its address;
  - private playback ids never on public pages;
  - forged webhooks and hand-offs refused;
  - session cookie flags and sign-in throttling;
  - the "return to" address.
- **Security check from outside** (`npm run security:check -- --url <site>`), 42 checks. It runs in CI after the e2e suite, and can be run by anyone against staging or production because it only reads. It covers:
  - HTTPS redirect and HSTS;
  - security headers and a new nonce per response;
  - search engine settings;
  - staff-area redirects and caching;
  - 12 files that must never be served;
  - refused uploads, beats and webhooks;
  - escaping of search terms;
  - 404 pages that don't leak internals, and a health check that reveals nothing else.

  Staging result on 6 Dec 2026: 40 passed. The beat check fails only because the audience endpoint isn't deployed yet, and the login check is fixed by this release.

## 4. After each deployment (5 minutes)
1. **Admin → System check**: every line OK, or Info. "Your address" should be your own internet address. If it shows the server's address or "unknown", tell the developer: rate limits would then be shared by everyone.
2. From a computer with the repository: `npm run security:check -- --url https://webtv.eyemedia.ng`. Every line should say PASS.
3. Sign in as each role you use and open the pages that role needs.

## 5. Manual test checklist for staging (before going live)

Test on an Android phone with Chrome, an iPhone with Safari, and a desktop with Chrome or Edge, on Wi-Fi and on mobile data.

**Public site**
- [ ] Home, Watch TV, Live events, TV guide, Archive and a video page open with no sideways scrolling on the phone.
- [ ] **Watch TV:** one tap starts the programme on air.
  - [ ] Two devices show the same moment, within a few seconds.
  - [ ] Pausing shows **Back to live**, which returns to the current point.
  - [ ] When a programme ends, the next one starts by itself.
  - [ ] Data saver lowers quality.
- [ ] **Off air, Starting soon and a live event taking over** each show the right screen at the right time (schedule a short test).
- [ ] **Archive:** search, category and date filters, page 2.
- [ ] **Video page:** plays, shows related videos, and sharing the link shows a preview with title and picture.
- [ ] **A live event:** goes live, shows on the home page and the live page, then ends and becomes a replay draft.

**Staff**
- [ ] A reporter uploads from a phone, sends it for review, and can't publish.
- [ ] A moderator or editor approves using the checklist. The video is public within a minute.
- [ ] Rejecting requires a note.
- [ ] **Channel:** build a day, copy it to the next day, change on-air hours, and add fallback items. The public guide changes within a minute.
- [ ] **Channel audience:** while two devices watch, "Watching now" shows 2 within about a minute.
- [ ] **Users:** create a reporter, deactivate them, and check they're signed out at once.
- [ ] **Audit & History:** the above actions are listed.

**Accessibility (quick)**
- [ ] Every page can be used with the keyboard alone: Tab, Enter, Space, and visible focus.
- [ ] Zoom to 200%: nothing overlaps or is cut off.
- [ ] Images and buttons have names. Check with a screen reader (TalkBack or VoiceOver) on the home and Watch TV pages.

## 6. Still to decide (not code)
- **Secrets rotation:** if a secret is ever shared by mistake (Mux tokens, signing key, webhook secrets, `IP_HASH_SECRET`), replace it in Mux and in cPanel, then restart.
- **Backups:** turn on daily cPanel database backups, and keep a copy off the server before each release (Part B step 0).
- **Staff passwords:** long passphrases, one account per person, and deactivate leavers the same day. Two-factor sign-in isn't built; consider it before the election period.
- **Penetration test:** for election-scale exposure, an outside security test of the production site is recommended. These checks don't replace one.
