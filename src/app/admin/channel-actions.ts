'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from '@/lib/revalidate'
import { redirect } from 'next/navigation'
import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { authorize } from '@/lib/auth'
import {
  addDays,
  appendStart,
  closeGapAfterRemoval,
  formatHm,
  lagosDateString,
  lagosDateToStart,
  parseHm,
  swapWithNeighbour,
  videoPlayability,
  PLAYABILITY_TEXT,
} from '@/lib/channel-core'
import { getChannel, loadSlots, loadVideosLite } from '@/lib/channel'

const MIN = 60_000
const DAY = 24 * 60 * MIN

const dateField = z.string().refine((v) => lagosDateToStart(v) !== null, 'Pick a valid date.')

function back(date: string, kind: 'notice' | 'error', text: string): never {
  redirect(`/admin/channel?date=${encodeURIComponent(date)}&${kind}=${encodeURIComponent(text.slice(0, 300))}`)
}

function refresh() {
  revalidatePath('/admin/channel')
  revalidatePath('/tv/channel')
  revalidatePath('/tv/schedule')
}

async function dayOf(form: FormData) {
  const date = dateField.safeParse(form.get('date'))
  if (!date.success) redirect('/admin/channel?error=Pick+a+valid+date.')
  return { date: date.data, dayStart: lagosDateToStart(date.data)! }
}

/** Throws a user-readable string if the range overlaps another slot (optionally ignoring some slot ids). */
async function overlapMessage(channelId: string, startsAt: Date, endsAt: Date, ignoreIds: string[] = [], tx: typeof db = db): Promise<string | null> {
  const rows = await tx
    .select()
    .from(schema.channelSlots)
    .where(and(eq(schema.channelSlots.channelId, channelId), lt(schema.channelSlots.startsAt, endsAt), gt(schema.channelSlots.endsAt, startsAt)))
    .limit(5)
  const hit = rows.find((r) => !ignoreIds.includes(r.id))
  return hit ? `That time overlaps another item (${formatHm(hit.startsAt)} to ${formatHm(hit.endsAt)}).` : null
}

/* ------------------------------------------------------------------ */
/* Schedule slots                                                       */
/* ------------------------------------------------------------------ */

export async function addVideoSlot(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { date, dayStart } = await dayOf(form)
  const parsed = z
    .object({ videoId: z.uuid(), mode: z.enum(['append', 'at']), time: z.string().optional() })
    .safeParse({ videoId: form.get('videoId'), mode: form.get('mode'), time: form.get('time') ?? undefined })
  if (!parsed.success) back(date, 'error', 'Choose a video to add.')
  const { videoId, mode, time } = parsed.data

  const channel = await getChannel()
  const video = (await loadVideosLite([videoId])).get(videoId)
  if (!video) back(date, 'error', 'That video no longer exists.')

  const daySlots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + DAY))
  let startsAt: Date
  if (mode === 'at') {
    const m = parseHm(time ?? '')
    if (m === null || m >= 1440) back(date, 'error', 'Enter the start time as HH:MM, for example 18:30.')
    startsAt = new Date(dayStart.getTime() + m * MIN)
  } else {
    startsAt = appendStart(daySlots, dayStart, channel)
  }
  const endsAt = new Date(startsAt.getTime() + (video.durationSeconds ?? 0) * 1000)
  const playable = videoPlayability(video, endsAt)
  if (!playable.ok) back(date, 'error', `${video.title} cannot be scheduled: ${PLAYABILITY_TEXT[playable.reason]}.`)

  const id = randomUUID()
  const clash = await db.transaction(async (tx) => {
    const msg = await overlapMessage(channel.id, startsAt, endsAt, [], tx as unknown as typeof db)
    if (msg) return msg
    await tx.insert(schema.channelSlots).values({ id, channelId: channel.id, kind: 'video', videoId, startsAt, endsAt, pinned: mode === 'at', createdBy: user.id })
    return null
  })
  if (clash) back(date, 'error', clash)
  await recordAudit(user, 'channel.slot_added', { type: 'video', id: videoId, label: video.title }, `${lagosDateString(startsAt)} ${formatHm(startsAt)}–${formatHm(endsAt)}`)
  refresh()
  back(date, 'notice', `${video.title} added at ${formatHm(startsAt)}.`)
}

export async function addLiveSlot(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { date } = await dayOf(form)
  const parsed = z.object({ eventId: z.uuid() }).safeParse({ eventId: form.get('eventId') })
  if (!parsed.success) back(date, 'error', 'Choose a live event to add.')

  const channel = await getChannel()
  const ev = await db.query.liveEvents.findFirst({ where: eq(schema.liveEvents.id, parsed.data.eventId) })
  if (!ev) back(date, 'error', 'That live event no longer exists.')
  if (ev.status === 'ended' || ev.status === 'cancelled') back(date, 'error', 'Only scheduled or live events can be added.')
  const already = await db.query.channelSlots.findFirst({ where: eq(schema.channelSlots.liveEventId, ev.id) })
  if (already) back(date, 'error', 'That live event is already in the schedule.')

  const startsAt = ev.startsAt
  const endsAt = ev.endsAt && ev.endsAt > startsAt ? ev.endsAt : new Date(startsAt.getTime() + 60 * MIN)
  const clash = await db.transaction(async (tx) => {
    const msg = await overlapMessage(channel.id, startsAt, endsAt, [], tx as unknown as typeof db)
    if (msg) return msg
    await tx.insert(schema.channelSlots).values({ id: randomUUID(), channelId: channel.id, kind: 'live_event', liveEventId: ev.id, startsAt, endsAt, pinned: true, createdBy: user.id })
    return null
  })
  if (clash) back(date, 'error', clash)
  await recordAudit(user, 'channel.slot_added', { type: 'live_event', id: ev.id, label: ev.title }, `${formatHm(startsAt)}–${formatHm(endsAt)}`)
  refresh()
  back(lagosDateString(startsAt), 'notice', `${ev.title} added to the channel at ${formatHm(startsAt)}.`)
}

export async function removeSlot(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { date } = await dayOf(form)
  const id = z.uuid().safeParse(form.get('id'))
  if (!id.success) back(date, 'error', 'Invalid item.')
  const slot = await db.query.channelSlots.findFirst({ where: eq(schema.channelSlots.id, id.data) })
  if (!slot) back(date, 'notice', 'That item was already removed.')

  const closeGap = form.get('closeGap') === 'on'
  await db.transaction(async (tx) => {
    const around = closeGap ? await loadSlots(slot.channelId, slot.startsAt, new Date(slot.startsAt.getTime() + DAY)) : []
    await tx.delete(schema.channelSlots).where(eq(schema.channelSlots.id, slot.id))
    for (const u of closeGapAfterRemoval(around, slot.id)) {
      await tx.update(schema.channelSlots).set({ startsAt: u.startsAt, endsAt: u.endsAt }).where(eq(schema.channelSlots.id, u.id))
    }
  })
  await recordAudit(user, 'channel.slot_removed', { type: slot.kind === 'video' ? 'video' : 'live_event', id: slot.videoId ?? slot.liveEventId ?? slot.id, label: slot.kind }, `${formatHm(slot.startsAt)}–${formatHm(slot.endsAt)}${closeGap ? ', gap closed' : ''}`)
  refresh()
  back(date, 'notice', 'Removed from the schedule.')
}

export async function moveSlot(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { date } = await dayOf(form)
  const parsed = z.object({ id: z.uuid(), direction: z.enum(['up', 'down']) }).safeParse({ id: form.get('id'), direction: form.get('direction') })
  if (!parsed.success) back(date, 'error', 'Invalid request.')
  const slot = await db.query.channelSlots.findFirst({ where: eq(schema.channelSlots.id, parsed.data.id) })
  if (!slot) back(date, 'error', 'That item is no longer in the schedule.')

  const near = await loadSlots(slot.channelId, new Date(slot.startsAt.getTime() - DAY), new Date(slot.endsAt.getTime() + DAY))
  const result = swapWithNeighbour(near, slot.id, parsed.data.direction)
  if (!result.ok) back(date, 'error', result.message)
  await db.transaction(async (tx) => {
    for (const u of result.updates) {
      await tx.update(schema.channelSlots).set({ startsAt: u.startsAt, endsAt: u.endsAt }).where(eq(schema.channelSlots.id, u.id))
    }
  })
  await recordAudit(user, 'channel.slot_moved', { type: 'video', id: slot.videoId ?? slot.id, label: slot.kind }, parsed.data.direction)
  refresh()
  back(date, 'notice', 'Moved.')
}

/** Copies the video slots of one day onto each day of a range, at the same times. Live events are not copied. */
export async function copyDay(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { date, dayStart } = await dayOf(form)
  const to = dateField.safeParse(form.get('to'))
  const until = dateField.safeParse(form.get('until') || form.get('to'))
  if (!to.success || !until.success) back(date, 'error', 'Pick the day to copy to.')
  const firstTarget = lagosDateToStart(to.data)!
  const lastTarget = lagosDateToStart(until.data)!
  const days = Math.round((lastTarget.getTime() - firstTarget.getTime()) / DAY) + 1
  if (days < 1 || days > 31) back(date, 'error', 'Copy to between 1 and 31 days at a time.')
  if (firstTarget.getTime() === dayStart.getTime() || (firstTarget <= dayStart && lastTarget >= dayStart)) back(date, 'error', 'Choose days other than the one you are copying from.')

  const channel = await getChannel()
  const source = (await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + DAY))).filter((s) => s.kind === 'video' && s.videoId && s.startsAt >= dayStart)
  if (!source.length) back(date, 'error', 'There are no videos on that day to copy.')
  const videos = await loadVideosLite(source.map((s) => s.videoId!))

  let copied = 0
  let skipped = 0
  for (let d = 0; d < days; d++) {
    const shift = addDays(firstTarget, d).getTime() - dayStart.getTime()
    for (const s of source) {
      const startsAt = new Date(s.startsAt.getTime() + shift)
      const endsAt = new Date(s.endsAt.getTime() + shift)
      const v = videos.get(s.videoId!)
      if (!v || !videoPlayability(v, endsAt).ok) {
        skipped++
        continue
      }
      const ok = await db.transaction(async (tx) => {
        if (await overlapMessage(channel.id, startsAt, endsAt, [], tx as unknown as typeof db)) return false
        await tx.insert(schema.channelSlots).values({ id: randomUUID(), channelId: channel.id, kind: 'video', videoId: s.videoId, startsAt, endsAt, pinned: s.pinned, createdBy: user.id })
        return true
      })
      if (ok) copied++
      else skipped++
    }
  }
  await recordAudit(user, 'channel.day_copied', { type: 'channel', id: channel.id, label: 'Eye TV' }, `${date} → ${to.data}${days > 1 ? ` … ${until.data}` : ''}: ${copied} copied, ${skipped} skipped`)
  refresh()
  back(to.data, 'notice', `Copied ${copied} item${copied === 1 ? '' : 's'}${skipped ? `; ${skipped} skipped (overlap, or no longer cleared to air)` : ''}.`)
}

/* ------------------------------------------------------------------ */
/* Settings and fallback playlist                                       */
/* ------------------------------------------------------------------ */

const settingsSchema = z.object({
  onAirStart: z.string().refine((v) => parseHm(v) !== null && parseHm(v)! < 1440, 'Use HH:MM, for example 07:00.'),
  onAirEnd: z.string().refine((v) => parseHm(v) !== null, 'Use HH:MM, for example 23:00 (24:00 is allowed).'),
  startingSoonMinutes: z.coerce.number().int().min(1).max(60),
  offAirMessage: z.string().trim().max(300).optional(),
})

export async function saveChannelSettings(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const parsed = settingsSchema.safeParse({
    onAirStart: form.get('onAirStart'),
    onAirEnd: form.get('onAirEnd'),
    startingSoonMinutes: form.get('startingSoonMinutes'),
    offAirMessage: form.get('offAirMessage') ?? '',
  })
  if (!parsed.success) redirect(`/admin/channel/settings?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? 'Check the settings.')}`)
  const channel = await getChannel()
  await db
    .update(schema.channels)
    .set({ ...parsed.data, offAirMessage: parsed.data.offAirMessage || null, updatedAt: new Date() })
    .where(eq(schema.channels.id, channel.id))
  await recordAudit(user, 'channel.settings_updated', { type: 'channel', id: channel.id, label: 'Eye TV' }, `${parsed.data.onAirStart}–${parsed.data.onAirEnd}`)
  refresh()
  redirect('/admin/channel/settings?notice=Settings+saved.')
}

export async function addFallbackItem(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const videoId = z.uuid().safeParse(form.get('videoId'))
  if (!videoId.success) redirect('/admin/channel/settings?error=Choose+a+video.')
  const channel = await getChannel()
  const video = (await loadVideosLite([videoId.data])).get(videoId.data)
  if (!video) redirect('/admin/channel/settings?error=That+video+no+longer+exists.')
  const ok = videoPlayability(video, new Date(Date.now() + 24 * 60 * MIN))
  if (!ok.ok) redirect(`/admin/channel/settings?error=${encodeURIComponent(`${video.title}: ${PLAYABILITY_TEXT[ok.reason]}.`)}`)
  const existing = await db.select().from(schema.channelFallbackItems).where(eq(schema.channelFallbackItems.channelId, channel.id)).orderBy(asc(schema.channelFallbackItems.position))
  if (existing.some((e) => e.videoId === video.id)) redirect('/admin/channel/settings?error=That+video+is+already+in+the+fallback+playlist.')
  await db.insert(schema.channelFallbackItems).values({ id: randomUUID(), channelId: channel.id, videoId: video.id, position: existing.length })
  await recordAudit(user, 'channel.fallback_changed', { type: 'video', id: video.id, label: video.title }, 'added')
  refresh()
  redirect('/admin/channel/settings?notice=Added+to+the+fallback+playlist.')
}

export async function removeFallbackItem(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const id = z.uuid().safeParse(form.get('id'))
  if (!id.success) redirect('/admin/channel/settings?error=Invalid+item.')
  const channel = await getChannel()
  await db.delete(schema.channelFallbackItems).where(and(eq(schema.channelFallbackItems.id, id.data), eq(schema.channelFallbackItems.channelId, channel.id)))
  await renumberFallback(channel.id)
  await recordAudit(user, 'channel.fallback_changed', { type: 'channel', id: channel.id, label: 'Eye TV' }, 'removed')
  refresh()
  redirect('/admin/channel/settings?notice=Removed.')
}

export async function moveFallbackItem(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const parsed = z.object({ id: z.uuid(), direction: z.enum(['up', 'down']) }).safeParse({ id: form.get('id'), direction: form.get('direction') })
  if (!parsed.success) redirect('/admin/channel/settings?error=Invalid+request.')
  const channel = await getChannel()
  const items = await db.select().from(schema.channelFallbackItems).where(eq(schema.channelFallbackItems.channelId, channel.id)).orderBy(asc(schema.channelFallbackItems.position))
  const i = items.findIndex((x) => x.id === parsed.data.id)
  const j = parsed.data.direction === 'up' ? i - 1 : i + 1
  if (i >= 0 && items[j]) {
    const order = items.map((x) => x.id)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
    await db.transaction(async (tx) => {
      for (const [pos, itemId] of order.entries()) await tx.update(schema.channelFallbackItems).set({ position: pos }).where(eq(schema.channelFallbackItems.id, itemId))
    })
    await recordAudit(user, 'channel.fallback_changed', { type: 'channel', id: channel.id, label: 'Eye TV' }, 'reordered')
  }
  refresh()
  redirect('/admin/channel/settings')
}

async function renumberFallback(channelId: string) {
  const items = await db.select().from(schema.channelFallbackItems).where(eq(schema.channelFallbackItems.channelId, channelId)).orderBy(asc(schema.channelFallbackItems.position))
  for (const [pos, item] of items.entries()) {
    if (item.position !== pos) await db.update(schema.channelFallbackItems).set({ position: pos }).where(eq(schema.channelFallbackItems.id, item.id))
  }
}

