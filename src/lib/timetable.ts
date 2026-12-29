/**
 * Programmes and the daily timetable (decision D27): the pure rules, with no database and no clock of their own.
 *
 * The broadcast day starts at 06:00 Lagos time. Each block has only a start time and runs until the next one starts,
 * so the timetable can never have a gap or an overlap. The timetable says what is planned; what really plays is
 * still the channel's slots (channel-core.ts), which are filled from it.
 */
import { formatHm, videoPlayability, type SlotLite, type VideoLite } from './channel-core'
import type { GuideEntry } from './channel-payload'

const MIN = 60_000
const DAY_MIN = 1440
const DAY = DAY_MIN * MIN
export const DAY_START_MIN = 6 * 60

/** `episode`: the newest episode. `repeat`: again what the programme showed earlier that day. `replay`: the whole day's programmes again. `filler`: the fallback playlist. */
export const BLOCK_MODES = ['episode', 'repeat', 'replay', 'filler'] as const
export type BlockMode = (typeof BLOCK_MODES)[number]
export const MODE_LABELS: Record<BlockMode, string> = {
  episode: 'New episode',
  repeat: 'Repeat from earlier that day',
  replay: 'Replay the day’s programmes',
  filler: 'Fallback videos',
}

export type Programme = { id: string; slug: string; name: string; description: string; colour: string; isNews: boolean; active: boolean; position: number }
export type TimetableBlock = { id: string; startMinute: number; programmeId: string | null; name: string | null; mode: BlockMode }
export type DayBlock = { id: string; startsAt: Date; endsAt: Date; name: string; programme: Programme | null; mode: BlockMode }

/** The 06:00 at which the broadcast day containing `at` began. */
export function broadcastDayStart(at: Date): Date {
  const shift = DAY_START_MIN * MIN - 60 * MIN // Lagos is UTC+1
  return new Date(Math.floor((at.getTime() - shift) / DAY) * DAY + shift)
}

/** 06:00 of a calendar day, from that day's midnight. */
export const broadcastStartOf = (midnight: Date) => new Date(midnight.getTime() + DAY_START_MIN * MIN)

const rel = (minute: number) => (minute - DAY_START_MIN + DAY_MIN) % DAY_MIN

/** The timetable laid out on one broadcast day. The last block runs until the first one of the next day. */
export function dayBlocks(blocks: TimetableBlock[], programmes: Map<string, Programme>, dayStart: Date): DayBlock[] {
  const sorted = [...blocks].sort((a, b) => rel(a.startMinute) - rel(b.startMinute))
  return sorted.map((b, i) => {
    const programme = b.programmeId ? (programmes.get(b.programmeId) ?? null) : null
    const end = i + 1 < sorted.length ? rel(sorted[i + 1]!.startMinute) : rel(sorted[0]!.startMinute) + DAY_MIN
    return {
      id: b.id,
      startsAt: new Date(dayStart.getTime() + rel(b.startMinute) * MIN),
      endsAt: new Date(dayStart.getTime() + end * MIN),
      name: b.name || programme?.name || 'Eye TV',
      programme,
      mode: b.mode,
    }
  })
}

/**
 * The programme name to show for a scheduled video: the timetable's own name for that time when it is the same
 * programme ("EYE TV Midday News"), otherwise the programme's name. Null when the video belongs to no programme.
 */
export function programmeTitle(video: Pick<VideoLite, 'programmeId'>, startsAt: Date, blocks: TimetableBlock[], programmes: Map<string, Programme>): string | null {
  const p = video.programmeId ? programmes.get(video.programmeId) : undefined
  if (!p) return null
  const day = broadcastDayStart(startsAt)
  for (const start of [day, new Date(day.getTime() - DAY)]) {
    const block = dayBlocks(blocks, programmes, start).find((b) => b.startsAt <= startsAt && startsAt < b.endsAt)
    if (block) return block.programme?.id === p.id ? block.name : p.name
  }
  return p.name
}

const inside = (s: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => s.startsAt < b.endsAt && s.endsAt > b.startsAt

/** Does this slot carry what the block promises? Blocks without a programme accept any video. */
export const fitsBlock = (s: SlotLite, b: DayBlock, videos: Map<string, VideoLite>) =>
  s.kind === 'video' && s.startsAt >= b.startsAt && s.startsAt < b.endsAt && (!b.programme || videos.get(s.videoId ?? '')?.programmeId === b.programme.id)

/* ---------------- Public guide ---------------- */

export type DayGuideEntry = GuideEntry & { episode: string | null; programmeSlug: string | null; isNews: boolean; repeat: boolean }

const plain = (e: GuideEntry): DayGuideEntry => ({ ...e, episode: null, programmeSlug: null, isNews: false, repeat: false })

/**
 * The guide for one broadcast day: the timetable, with the episode under each programme once one is chosen. Anything
 * else on the schedule (a live event, a special) takes its own row and pushes the timetable aside for that time.
 * Today shows the whole timetable. A day that is over lists only what was really scheduled.
 */
export function timetableGuide(input: {
  blocks: DayBlock[]
  slots: SlotLite[]
  /** The same slots, as the public may see them (guideEntries). */
  entries: GuideEntry[]
  videos: Map<string, VideoLite>
  programmes: Map<string, Programme>
  now: Date
}): DayGuideEntry[] {
  const { blocks, videos, programmes, now } = input
  const slotById = new Map(input.slots.map((s) => [s.id, s]))
  const out: DayGuideEntry[] = []
  const used = new Set<string>()
  const own = new Map<string, GuideEntry[]>()
  for (const b of blocks) {
    const mine = input.entries.filter((e) => {
      const s = slotById.get(e.id)
      return s && !used.has(e.id) && fitsBlock(s, b, videos)
    })
    mine.forEach((e) => used.add(e.id))
    own.set(b.id, mine)
  }
  const others = input.entries.filter((e) => !used.has(e.id))
  for (const e of others) {
    const v = videos.get(slotById.get(e.id)?.videoId ?? '')
    const p = v?.programmeId && !e.replaced ? programmes.get(v.programmeId) : undefined
    out.push(p ? { ...plain(e), title: p.name, episode: e.title, programmeSlug: p.active ? p.slug : null, isNews: p.isNews } : plain(e))
  }
  const over = blocks.length > 0 && blocks.at(-1)!.endsAt <= now
  for (const b of blocks) {
    const mine = own.get(b.id)!
    if (over && !mine.length) continue
    // The parts of the block that nothing else takes.
    let parts: [number, number][] = [[b.startsAt.getTime(), b.endsAt.getTime()]]
    for (const o of others) {
      parts = parts.flatMap(([a, z]): [number, number][] => (o.endsAt <= a || o.startsAt >= z ? [[a, z]] : [[a, o.startsAt], [o.endsAt, z]]))
    }
    parts
      .filter(([a, z]) => z - a >= 5 * MIN)
      .forEach(([a, z], i) => {
        const e = mine.find((m) => m.startsAt >= a && m.startsAt < z && !m.replaced)
        out.push({
          id: i ? `${b.id}-${i}` : b.id,
          kind: 'video',
          title: b.name,
          startsAt: a,
          endsAt: z,
          replaced: false,
          liveEventId: null,
          eventStatus: null,
          episode: b.programme ? (e?.title ?? null) : null,
          programmeSlug: b.programme?.active ? b.programme.slug : null,
          isNews: Boolean(b.programme?.isNews),
          repeat: b.mode === 'repeat' || b.mode === 'replay',
        })
      })
  }
  return out.sort((a, b) => a.startsAt - b.startsAt)
}

/* ---------------- Filling a day ---------------- */

export type Episode = VideoLite & { createdAt: Date; /** Last time it is or was on the schedule. */ lastScheduled: Date | null }
export type NewSlot = { blockId: string; videoId: string; startsAt: Date; endsAt: Date; pinned: boolean }

/** A file a few seconds over its slot is trimmed instead of refused. */
export const TRIM_SECONDS = 30
export const fitsLength = (v: Pick<VideoLite, 'durationSeconds'>, ms: number) => Boolean(v.durationSeconds) && v.durationSeconds! * 1000 <= ms + TRIM_SECONDS * 1000

const endOf = (startsAt: Date, v: VideoLite, limit: Date) => new Date(Math.min(startsAt.getTime() + v.durationSeconds! * 1000, limit.getTime()))

/**
 * Chooses a video for every empty block that has not started yet. It never touches what is already scheduled.
 * News is left for staff to choose, so an old bulletin can never go out by mistake.
 */
export function planDay(input: { blocks: DayBlock[]; slots: SlotLite[]; episodes: Episode[]; now: Date }): NewSlot[] {
  const { blocks, slots, now } = input
  const byId = new Map(input.episodes.map((e) => [e.id, e]))
  const last = new Map(input.episodes.map((e) => [e.id, e.lastScheduled?.getTime() ?? null]))
  const planned: NewSlot[] = []
  const dayStart = blocks[0]?.startsAt.getTime() ?? 0
  const free = (b: DayBlock) => b.startsAt >= now && !slots.some((s) => inside(s, b))
  const put = (b: DayBlock, v: VideoLite, startsAt: Date, pinned: boolean) => {
    planned.push({ blockId: b.id, videoId: v.id, startsAt, endsAt: endOf(startsAt, v, b.endsAt), pinned })
    last.set(v.id, startsAt.getTime())
  }
  /** What has been placed today before `t`, oldest first. */
  const today = (t: Date) =>
    [...slots.filter((s) => s.kind === 'video' && s.videoId).map((s) => ({ videoId: s.videoId!, startsAt: s.startsAt })), ...planned]
      .filter((s) => s.startsAt.getTime() >= dayStart && s.startsAt < t)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const pick = (b: DayBlock): VideoLite | null => {
    const length = b.endsAt.getTime() - b.startsAt.getTime()
    const ok = input.episodes.filter((v) => v.programmeId === b.programme!.id && fitsLength(v, length) && videoPlayability(v, b.endsAt).ok)
    if (b.mode === 'repeat') {
      const earlier = today(b.startsAt).reverse().find((s) => ok.some((v) => v.id === s.videoId))
      if (earlier) return byId.get(earlier.videoId)!
    }
    const fills = (v: Episode) => (v.durationSeconds! * 1000 >= length / 2 ? 0 : 1)
    const fresh = ok.filter((v) => last.get(v.id) === null).sort((a, z) => fills(a) - fills(z) || z.createdAt.getTime() - a.createdAt.getTime())
    if (fresh[0]) return fresh[0]
    return ok.sort((a, z) => fills(a) - fills(z) || last.get(a.id)! - last.get(z.id)!)[0] ?? null
  }

  for (const b of blocks) {
    if (!free(b) || b.mode === 'filler' || b.programme?.isNews) continue
    if (b.mode !== 'replay') {
      const v = b.programme && pick(b)
      if (v) put(b, v, b.startsAt, true)
      continue
    }
    const newsIds = new Set(blocks.filter((x) => x.programme?.isNews).map((x) => x.programme!.id))
    const pool = [...new Set(today(b.startsAt).map((s) => s.videoId))]
      .map((id) => byId.get(id))
      .filter((v): v is Episode => Boolean(v && v.programmeId && !newsIds.has(v.programmeId) && videoPlayability(v, b.endsAt).ok))
    let t = b.startsAt
    // Go round the day's programmes until nothing more fits.
    for (let placed = true; placed && pool.length; ) {
      placed = false
      for (const v of pool) {
        if (!fitsLength(v, b.endsAt.getTime() - t.getTime())) continue
        put(b, v, t, false)
        t = planned.at(-1)!.endsAt
        placed = true
        if (t >= b.endsAt || planned.length > 500) return planned
      }
    }
  }
  return planned
}

/* ---------------- Staff view of a day ---------------- */

export type BlockState = 'ready' | 'live' | 'needed' | 'automatic' | 'problem'

export function blockState(b: DayBlock, slots: SlotLite[], videos: Map<string, VideoLite>): { state: BlockState; slots: SlotLite[] } {
  const here = slots.filter((s) => inside(s, b)).sort((a, z) => a.startsAt.getTime() - z.startsAt.getTime())
  if (here.some((s) => s.kind === 'live_event')) return { state: 'live', slots: here }
  if (here.length) {
    const bad = here.some((s) => {
      const v = videos.get(s.videoId ?? '')
      return !v || !videoPlayability(v, s.endsAt).ok
    })
    return { state: bad ? 'problem' : 'ready', slots: here }
  }
  return { state: b.mode === 'filler' ? 'automatic' : 'needed', slots: [] }
}

export const blockLength = (b: { startsAt: Date; endsAt: Date }) => Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / MIN)
export const blockTimes = (b: { startsAt: Date; endsAt: Date }) => `${formatHm(b.startsAt)}–${formatHm(b.endsAt)}`
export const minutesText = (m: number) => (m >= 120 && m % 60 === 0 ? `${m / 60} hours` : `${m} mins`)

/* ---------------- When a programme is on ---------------- */

export type AirTime = { id: string; time: string; minutes: number; name: string; repeat: boolean }

export function airTimes(programmeId: string, blocks: TimetableBlock[], programmes: Map<string, Programme>): AirTime[] {
  // Any day will do: the timetable is the same every day.
  return dayBlocks(blocks, programmes, broadcastDayStart(new Date(0)))
    .filter((b) => b.programme?.id === programmeId)
    .map((b) => ({ id: b.id, time: formatHm(b.startsAt), minutes: blockLength(b), name: b.name, repeat: b.mode === 'repeat' }))
}

export function timesText(times: AirTime[]): string {
  if (!times.length) return 'See the TV guide'
  if (times.length > 3) return `${times.length} times a day from ${times[0]!.time}`
  return `Daily at ${times.map((t) => t.time).join(times.length === 2 ? ' and ' : ', ')}`
}
