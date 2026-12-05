# Eye TV Linear Channel — technical design (CR-001, draft)

Status: draft, pending owner approval of FR-14 (see the Notion page "SRS v1.2 DRAFT — CR-001"). Nothing here is built yet.

## Owner decisions (Dec 2026)
Fixed daily hours first (24/7 by design) · everyone in sync · one channel · six-month timeline stays · rights: recommended policy awaiting confirmation.

## Approach: virtual channel
The server holds one schedule. For any moment it can say which item is on and how many seconds in. The browser plays that video from that offset and asks again when the item ends. Live events stay as they are; a live-event slot takes the channel over while the event is on air.

## What is reused
- `videos` (duration comes from the Mux asset), the review workflow, Mux playback tokens.
- `live_events` and its stream controls, webhooks and replay creation: unchanged.
- `/tv/schedule`: extended into the TV guide.
- Central RBAC and audit log.

## Data model (new)
- `channels`: id, slug, name, timezone (Africa/Lagos), on-air window settings, off-air message, fallback settings. One row now.
- `channel_slots`: id, channel_id, starts_at (UTC), ends_at (UTC), kind (`video` | `live_event`), video_id or live_event_id, pinned (fixed start), created_by. No overlaps (checked on write).
- `channel_fallback_items`: channel_id, video_id, position.
- On `videos`: broadcast clearance (basis, valid_until, notes) and visibility (`channel_only` | `channel_and_archive`). An `approved` state is needed for videos that may air but are not public.

## Resolver
`getChannelNow(channelId, at)` returns `{ state: 'program'|'live'|'starting_soon'|'fallback'|'off_air', item, offsetSeconds, next, serverNow }`. Rules:
1. A slot covers `at`: video → offset = at − starts_at; live event → live if the event is on air, else starting_soon for a configurable time, then fallback.
2. No slot, inside on-air hours → fallback playlist. Outside on-air hours → off_air with the next start time.
3. A video that is not ready, expired or failed → fallback.

## API and caching
`GET /api/channel/now` returns the resolver result plus a short-lived signed playback token for the current and next item only. It is cacheable for a few seconds at Cloudflare. The client works out its own position from `serverNow` and its own clock, asks again when an item ends, on a slow timer (about once a minute) and on visibility change, and corrects drift larger than a few seconds. No scrubbing. Pause → on resume jump to the live position.

## Privacy
Unpublished approved videos stay private on Mux. They play on the channel only through those short-lived tokens, so no public playback id is needed.

## Admin
Day timeline, add/remove/reorder, auto-chain back-to-back, pin live events, copy day/week, repeat pattern, warnings (gap, overlap, not ready, expired, uncleared), preview. Permission `channel.manage` for editor, media manager and admin. All changes audit-logged.

## Analytics
Concurrent viewers and viewing per programme without personal data. Options: a privacy-friendly heartbeat count of our own, or Mux Data (needs a privacy-policy update).

## Phases
A: data model, scheduler, channel page, rights fields. B: TV guide, fallback, live takeover, Off air, home and menu. C: analytics, caching/load, QA. Later: 24/7 playout engine and simulcast (separate cost approval).

## Screens needed from design
Watch Eye TV page (all player states) · TV guide · admin scheduler · menu and home changes.
