/**
 * Channel audience counting (FR-14.12). Pure logic, no I/O: the server keeps one tally in memory and writes
 * what it has counted to the database every few seconds.
 *
 * A viewer's player sends a beat about every 45 seconds while it is actually playing, with a random id made
 * for that browser tab. The id is used only here, in memory, to count each viewer once per minute; it is never
 * stored, so the database holds counts and nothing that identifies a person.
 */

export const MINUTE_MS = 60_000
/** Beat interval for the player. Under a minute, so every minute a viewer watches has at least one beat. */
export const BEAT_INTERVAL_MS = 45_000
/** Items that stopped being on air this long ago are still accepted (a beat can arrive just after a change). */
export const KEY_GRACE_MS = 3 * MINUTE_MS
/** A per-tab id: letters, digits, - and _, 8 to 64 characters. Anything else is refused. */
export const SID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

export type ViewingRow = { minute: Date; itemKey: string; title: string | null; state: string; viewers: number }
export type ItemInfo = { title: string | null; state: string }

export const minuteOf = (at: number) => Math.floor(at / MINUTE_MS) * MINUTE_MS

/** States worth counting: someone can only be watching when something plays. */
export const COUNTED_STATES = new Set(['program', 'fallback', 'live'])

/** Remembers which items were recently on air, so a beat names a real item and the title comes from the server. */
export class RecentItems {
  private items = new Map<string, ItemInfo & { until: number }>()

  note(key: string, info: ItemInfo, validUntil: number) {
    if (!COUNTED_STATES.has(info.state)) return
    const prev = this.items.get(key)
    this.items.set(key, { ...info, until: Math.max(validUntil, prev?.until ?? 0) })
  }

  get(key: string, at: number): ItemInfo | null {
    const it = this.items.get(key)
    if (!it || it.until + KEY_GRACE_MS < at) return null
    return { title: it.title, state: it.state }
  }

  sweep(at: number) {
    for (const [k, v] of this.items) if (v.until + KEY_GRACE_MS < at) this.items.delete(k)
  }
}

/** Counts each viewer once per minute and gathers the counts until they are written. */
export class ViewingTally {
  private seen = new Map<number, Set<string>>()
  private pending = new Map<string, ViewingRow>()

  /** Returns true when this beat added a viewer to the minute (false: already counted this minute). */
  beat(sid: string, itemKey: string, info: ItemInfo, at: number): boolean {
    const minute = minuteOf(at)
    let sids = this.seen.get(minute)
    if (!sids) {
      sids = new Set()
      this.seen.set(minute, sids)
      // Only the current and previous minute can still receive beats.
      for (const m of this.seen.keys()) if (m < minute - MINUTE_MS) this.seen.delete(m)
    }
    if (sids.has(sid)) return false
    sids.add(sid)
    const id = `${minute}|${itemKey}`
    const row = this.pending.get(id)
    if (row) row.viewers++
    else this.pending.set(id, { minute: new Date(minute), itemKey, title: info.title, state: info.state, viewers: 1 })
    return true
  }

  /** Takes the counts gathered so far; they are added to what the database already holds. */
  drain(): ViewingRow[] {
    const rows = [...this.pending.values()]
    this.pending.clear()
    return rows
  }

  /** Puts counts back after a failed write, so they are tried again with the next flush. */
  restore(rows: ViewingRow[]) {
    for (const r of rows) {
      const id = `${r.minute.getTime()}|${r.itemKey}`
      const cur = this.pending.get(id)
      if (cur) cur.viewers += r.viewers
      else this.pending.set(id, { ...r })
    }
  }
}

export type ProgrammeStats = {
  itemKey: string
  title: string | null
  state: string
  firstMinute: Date
  lastMinute: Date
  minutes: number
  viewerMinutes: number
  peak: number
  average: number
}

/** Per airing: viewer-minutes, peak and average viewers over the minutes it had any viewer. */
export function programmeStats(rows: ViewingRow[]): ProgrammeStats[] {
  const by = new Map<string, ProgrammeStats>()
  for (const r of rows) {
    const s = by.get(r.itemKey)
    if (!s) {
      by.set(r.itemKey, {
        itemKey: r.itemKey,
        title: r.title,
        state: r.state,
        firstMinute: r.minute,
        lastMinute: r.minute,
        minutes: 1,
        viewerMinutes: r.viewers,
        peak: r.viewers,
        average: 0,
      })
      continue
    }
    s.minutes++
    s.viewerMinutes += r.viewers
    s.peak = Math.max(s.peak, r.viewers)
    if (r.minute < s.firstMinute) s.firstMinute = r.minute
    if (r.minute > s.lastMinute) s.lastMinute = r.minute
    s.title ??= r.title
  }
  return [...by.values()]
    .map((s) => ({ ...s, average: Math.round((s.viewerMinutes / s.minutes) * 10) / 10 }))
    .sort((a, b) => a.firstMinute.getTime() - b.firstMinute.getTime())
}

/** Viewers across the whole channel, minute by minute (each viewer is in one item per minute, so items add up). */
export function concurrentByMinute(rows: ViewingRow[]): Map<number, number> {
  const m = new Map<number, number>()
  for (const r of rows) m.set(r.minute.getTime(), (m.get(r.minute.getTime()) ?? 0) + r.viewers)
  return m
}

/** Total watching time for display: minutes under an hour, then hours with one decimal ("45 min", "2.5 h"). */
export function formatViewerTime(viewerMinutes: number): string {
  if (viewerMinutes < 60) return `${viewerMinutes} min`
  const h = Math.round((viewerMinutes / 60) * 10) / 10
  return `${h.toLocaleString('en-NG', { maximumFractionDigits: 1 })} h`
}
