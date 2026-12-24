# Eye TV — caching and load (Phase C3)

## What is cached, and for how long

| What | Where | How long | Cleared early when |
|---|---|---|---|
| What is on the channel now (`/api/channel/now`, Watch TV, home strip) | app memory | 2 s, never past the end of the item | — |
| Video lists, featured, editor's picks, categories, video pages, archive searches | app memory | 30–60 s | any staff change |
| Live events (live now, upcoming, one event) | app memory | 10 s | any staff change or Mux webhook |
| TV guide and channel day | app memory | 30 s | any staff change |
| Logo and lower thirds (`/api/on-air`) | app memory and `s-maxage` header | 2 s | any staff change |
| `/api/channel/now` at a CDN/proxy | `s-maxage` header | up to 2 s | — |
| Scripts, styles, fonts (`/_next/static/…`) | browsers and CDN | 1 year (file names change each release) | new release |
| Video | Mux CDN | — | — (video never passes through the server) |

- Each query runs **at most once per cache period per app process**, however many people visit; visitors arriving together share one query.
- A staff change (publish, unpublish, schedule edit, live event change) clears the cache at once in the app that made it. If the host ever runs several app processes, the others catch up within the times above.
- HTML pages themselves are not cached by a CDN: each page carries a one-time security code (CSP nonce), so it is built for each visit, from cached data.
- View counts are added up in memory and written every 10 s (one write per video, not one per view). Audience counts are written every 15 s. Up to that much is lost if the app restarts.

## Load check

`scripts/load-check.mjs` (no extra installs) simulates viewers. From a computer with the repository:

```bash
npm run load:check -- --url https://webtv.eyemedia.ng --concurrency 10 --seconds 15
```

Options: `--paths /tv,/api/channel/now,beat` (`beat` sends the player's viewing beat), `--concurrency`, `--seconds`, `--max-p95 <ms>` (fails if slower), `--json`. Be gentle with shared hosting: start at 10 viewers, never against production at a busy time.

### Results (local test server, 4 CPU cores, MariaDB, demo content)

30 viewers requesting the main public pages in turn, 15 s:

| | Before C3 | After C3 |
|---|---|---|
| Requests per second | 113 | 174 |
| Database queries per request | 4.34 | 0.03 |
| Page time, median | 205–382 ms | 176–189 ms |
| Page time, 95th percentile | 309–542 ms | 231–250 ms |
| Errors | 0 | 0 |

100 viewers on the channel API only: `/api/channel/now` served about 1,150 requests per second (median 80 ms, no database queries). With beats mixed in, about 1,000 requests per second, all from cache and memory.

What is left is the cost of building pages (CPU), not the database.

## Capacity, roughly (for the 2027 election plan)

A viewer on **Watch TV** costs the server: one page load, then about one `/api/channel/now` per minute (or when the programme changes) and 1.3 viewing beats per minute: **about 2.3 small requests a minute**. Video comes from Mux and costs the server nothing.

**On-air graphics** add one small request (`/api/on-air`) per viewer about every 5 seconds while something is playing. The app watches the total: above about 25 a second (roughly 125 viewers) it tells players to ask less often, up to every 30 seconds. So the graphics add about 25 requests a second up to 750 viewers, and one per viewer per 30 seconds beyond that. On a VPS you can raise the limit with the setting `ON_AIR_MAX_RPS` (default 25) so changes arrive faster. Behind Cloudflare, add `/api/on-air` to the same Cache Rule as `/api/channel/now`.

- On the test server above, one app process could carry the API traffic of **tens of thousands** of watching viewers. Page loads (people arriving) are the heavier part: about 170 a second.
- **Shared cPanel hosting is the real limit.** Hosts cap CPU and the number of requests handled at the same time ("entry processes", often 20–30). At about 0.1 s a request, 20 at a time is about 200 requests a second, i.e. **a few thousand viewers watching at once, fewer if many arrive in the same minute** (e.g. a result announcement).
- Beats are limited to 600 a minute per network address (about 450 viewers behind one mobile-network address); extra beats are refused and those viewers are not counted, but they keep watching.

**Recommendations before a big night:**
1. Put the site behind Cloudflare (if it is not already) with a Cache Rule for `/api/channel/now` that respects the origin's cache headers: the app is then asked at most once every 2 s per Cloudflare location, however many people watch.
2. Ask the host for the account's limits (CPU, entry processes, `max_user_connections`) and run `eyetv:db-check`.
3. Run the load check against staging with 10, then 30 viewers, and keep the results.
4. For election-scale audiences, plan a VPS or a bigger plan (the app runs unchanged: `npm start` or the Docker image) and raise `DB_POOL_SIZE` only within the database's connection limit.
