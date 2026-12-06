# EyeReport — decisions

EyeReport continues the decision numbers of Eye TV ([../../docs/DECISIONS.md](../../docs/DECISIONS.md), D1–D23).
Approved by the owner on 6 Dec 2026. Launch target: **12 January 2027**, before the election.

| # | Decision | Why / notes |
|---|---|---|
| D24 | **Built with the same stack as Eye TV** (Next.js, MySQL, Drizzle), with business logic in the Next.js server for now. PCF v1.1.0 stays the target backend, as for Eye TV (D14). | Reuses what already works on staging; saves 3–4 weeks before the election. |
| D25 | **An account is required to report.** Citizens give name, phone number and email. They **sign in with their phone number**; a **6-digit code is emailed** to them (works 10 minutes, 5 tries, 2 re-sends). The first code confirms the email. Phone numbers are collected but **not verified yet**; SMS verification comes later. | Owner decision. Reporters can follow their reports in their dashboard; email codes cost nothing, SMS does. |
| D26 | **Web only for launch**, built for phones first. Native iOS/Android apps (ClickUp 2.5) come after launch. | SRS §3 already defers native apps. |
| D27 | **Abuse protection:** rate limits on every form (per connection, per phone, per email and site-wide), plus Cloudflare Turnstile on the public forms once the Cloudflare account exists. The sign-in forms never reveal whether a phone number has an account. | Election time draws fake and hostile reports. |
| D28 | **Media:** photos in Cloudflare R2, videos in Mux (as Eye TV). Until the Cloudflare account exists, photos are kept on the server disk in a private folder (`STORAGE_DIR`) outside the website. Photos are shrunk to 2048 px on the phone and all hidden data (EXIF location, camera details) is removed on the server. | R2 has no egress fees; Mux is already set up. A reporter's location must never leak through a photo. |
| D29 | **Map: OpenFreeMap tiles with MapLibre** (free, no key, no usage limits). The public map shows the **area** of a report, not the exact spot. | Owner asked for a free provider. OpenStreetMap's own tile servers forbid heavy use, so they are not used directly. |
| D30 | **Each Eye Media platform has its own address:** EyeReport on **report.eyemedia.ng**, Eye TV on its own, later Eye News and Eye Photo. One repository (`eyereport/` folder here), one look, links between them, and the signed hand-off for content. Each has its own database and release. | Owner decision. One platform's traffic or fault does not take down another. |
| D31 | **EyeReport has its own staff accounts** (same roles as Eye TV) for moderators and editors. One login across all platforms (ClickUp 0.5) comes later. | Quick to build, no dependency between the apps before January. |
| D32 | **Reports and accounts are kept indefinitely** for now; a retention period will be decided and published later. | Owner decision. |
| D35 | **Reporters are anonymous by default** when a report is published (“EyeReport citizen”); they can choose to be named. Location from the phone is optional and only editors see the exact spot. | Protects reporters during the election. |
| D33 | **Report categories (draft, editorial to confirm):** violence or intimidation; vote buying; polling unit problems; result tampering; BVAS/accreditation problems; traffic; public safety; infrastructure; other. | Election coverage first, everyday reporting after. |
| D34 | **Hand-off to Eye TV** uses the signed API already built in Eye TV ([EYE-REPORT-INTEGRATION.md](../../docs/EYE-REPORT-INTEGRATION.md)). EyeReport supplies the callback address (D20). | No contact details ever cross over. |
