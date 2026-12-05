/**
 * Short-lived, shared cache for public read queries (Phase C3).
 *
 * Every public page is rendered per request (each response carries its own CSP nonce), so without this a busy
 * page costs several database queries per viewer. With it, each distinct query runs at most once per TTL per app
 * process, whatever the audience, and concurrent requests for the same data share one query.
 *
 * Staff changes clear it at once in the process that made them (see `invalidatePublicData`); any other process
 * catches up within the TTL, which is why TTLs stay short.
 */

type Entry = { gen: number; expires: number; value?: unknown; pending?: Promise<unknown> }
type Store = { gen: number; maps: Map<string, Map<string, Entry>> }

// On globalThis: Next.js can load this module more than once (pages, route handlers, server actions), and they
// must all share one cache and one generation counter.
const g = globalThis as unknown as { eyeDataCache?: Store }
const store: Store = (g.eyeDataCache ??= { gen: 0, maps: new Map() })

/** Drops everything cached in this process. Called whenever staff change something the public site shows. */
export function invalidatePublicData() {
  store.gen++
  for (const m of store.maps.values()) m.clear()
}

const keyOf = (args: unknown[]) => (args.length ? JSON.stringify(args) : '')

/**
 * Wraps an async read so its result is shared for `ttlMs`. Arguments form the key (JSON). At most `max`
 * different keys are kept; the oldest goes first. Failures are not cached.
 * Callers must treat the result as read-only: it is the same object for everyone.
 */
export function cached<A extends unknown[], R>(
  name: string,
  ttlMs: number,
  fn: (...args: A) => Promise<R>,
  opts: { max?: number; now?: () => number } = {},
): (...args: A) => Promise<R> {
  const max = opts.max ?? 100
  const now = opts.now ?? Date.now
  let map = store.maps.get(name)
  if (!map) store.maps.set(name, (map = new Map()))
  const entries = map

  return (...args: A) => {
    const key = keyOf(args)
    const t = now()
    const hit = entries.get(key)
    if (hit && hit.gen === store.gen) {
      if (hit.pending) return hit.pending as Promise<R>
      if (hit.expires > t) return Promise.resolve(hit.value as R)
    }
    const gen = store.gen
    const entry: Entry = { gen, expires: 0 }
    const pending = fn(...args).then(
      (value) => {
        // Only keep it if nothing was invalidated while the query ran.
        if (entries.get(key) === entry && store.gen === gen) {
          entry.value = value
          entry.expires = now() + ttlMs
          entry.pending = undefined
        }
        return value
      },
      (err) => {
        if (entries.get(key) === entry) entries.delete(key)
        throw err
      },
    )
    entry.pending = pending
    entries.delete(key)
    entries.set(key, entry)
    if (entries.size > max) entries.delete(entries.keys().next().value!)
    return pending
  }
}
