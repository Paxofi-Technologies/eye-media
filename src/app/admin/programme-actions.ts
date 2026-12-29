'use server'

import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { TransactionRollbackError, and, eq, gt, inArray, lt } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { authorize } from '@/lib/auth'
import { getChannel, loadSlots } from '@/lib/channel'
import { PLAYABILITY_TEXT, formatHm, lagosDateToStart, overlaps, parseHm, videoPlayability } from '@/lib/channel-core'
import { loadEpisodes, loadTimetable } from '@/lib/programmes'
import { revalidatePath } from '@/lib/revalidate'
import { slugify } from '@/lib/slug'
import { BLOCK_MODES, blockTimes, broadcastStartOf, dayBlocks, fitsLength, planDay, type BlockMode } from '@/lib/timetable'

const DAY = 24 * 60 * 60_000

function back(path: string, kind: 'notice' | 'error', text: string): never {
  redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(text.slice(0, 300))}`)
}

function refresh() {
  for (const p of ['/admin/channel', '/admin/day', '/admin/timetable', '/admin/programmes', '/tv', '/tv/channel', '/tv/schedule', '/tv/programmes']) revalidatePath(p)
}

/* ---------------- Fill the day ---------------- */

async function loadDay(form: FormData) {
  const date = String(form.get('date') ?? '')
  const midnight = lagosDateToStart(date)
  if (!midnight) back('/admin/day', 'error', 'Pick a valid date.')
  const dayStart = broadcastStartOf(midnight)
  const [channel, table, episodes] = await Promise.all([getChannel(), loadTimetable(), loadEpisodes()])
  const blocks = dayBlocks(table.blocks, table.byId, dayStart)
  // Blocks can run past the next 06:00 when the first one starts later.
  const slots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + 2 * DAY))
  return { path: `/admin/day?date=${date}`, date, channel, blocks, slots, episodes }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Adds a slot unless something else is there by now (another member of staff may be working on the same day). */
async function insertFree(tx: Tx, channelId: string, userId: string, s: { videoId: string; startsAt: Date; endsAt: Date; pinned: boolean }) {
  const cs = schema.channelSlots
  const [clash] = await tx
    .select({ id: cs.id })
    .from(cs)
    .where(and(eq(cs.channelId, channelId), lt(cs.startsAt, s.endsAt), gt(cs.endsAt, s.startsAt)))
    .limit(1)
  if (clash) return false
  await tx.insert(cs).values({ id: randomUUID(), channelId, kind: 'video', videoId: s.videoId, startsAt: s.startsAt, endsAt: s.endsAt, pinned: s.pinned, createdBy: userId })
  return true
}

export async function fillDay(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { path, date, channel, blocks, slots, episodes } = await loadDay(form)
  const plan = planDay({ blocks, slots, episodes, now: new Date() })
  if (!plan.length) back(path, 'notice', 'Nothing to add: no empty slot has a ready episode.')
  const filled = new Set<string>()
  await db.transaction(async (tx) => {
    for (const s of plan) if (await insertFree(tx, channel.id, user.id, s)) filled.add(s.blockId)
  })
  await recordAudit(user, 'channel.day_filled', { type: 'channel', id: channel.id, label: 'Eye TV' }, `${date}: ${filled.size} slots`)
  refresh()
  back(path, 'notice', `${filled.size} slot${filled.size === 1 ? '' : 's'} filled.`)
}

/** Puts one episode in a slot (replacing what was there), or empties the slot when no episode is chosen. */
export async function setBlockEpisode(form: FormData): Promise<void> {
  const user = await authorize('channel.manage')
  const { path, date, channel, blocks, slots, episodes } = await loadDay(form)
  const block = blocks.find((b) => b.id === form.get('blockId'))
  if (!block) back(path, 'error', 'That slot is no longer in the timetable.')
  const at = `${path}#b-${block.id}`
  const fail = (text: string): never => redirect(`${path}&error=${encodeURIComponent(text)}#b-${block.id}`)
  if (block.endsAt <= new Date()) fail('That time has already passed.')

  const videos = new Map(episodes.map((e) => [e.id, e]))
  const old = slots.filter((s) => s.kind === 'video' && s.startsAt >= block.startsAt && s.startsAt < block.endsAt)
  const videoId = String(form.get('videoId') ?? '')
  const video = videos.get(videoId)
  if (videoId) {
    if (!video) return fail('Choose an episode.')
    if (!block.programme || video.programmeId !== block.programme.id) return fail('That video belongs to a different programme.')
    const ok = videoPlayability(video, block.endsAt)
    if (!ok.ok) return fail(`${video.title}: ${PLAYABILITY_TEXT[ok.reason]}.`)
    if (!fitsLength(video, block.endsAt.getTime() - block.startsAt.getTime())) return fail(`${video.title} is longer than this slot.`)
    const slot = { startsAt: block.startsAt, endsAt: new Date(Math.min(block.endsAt.getTime(), block.startsAt.getTime() + video.durationSeconds! * 1000)) }
    const clash = slots.find((s) => !old.includes(s) && overlaps(s, slot))
    if (clash) return fail(`Something else is scheduled from ${formatHm(clash.startsAt)} to ${formatHm(clash.endsAt)}. Remove it in Channel schedule first.`)
  }
  const done = await db.transaction(async (tx) => {
    if (old.length) await tx.delete(schema.channelSlots).where(inArray(schema.channelSlots.id, old.map((s) => s.id)))
    if (!video) return true
    const endsAt = new Date(Math.min(block.endsAt.getTime(), block.startsAt.getTime() + video.durationSeconds! * 1000))
    if (!(await insertFree(tx, channel.id, user.id, { videoId: video.id, startsAt: block.startsAt, endsAt, pinned: true }))) tx.rollback()
    return true
  }).catch((err) => {
    if (err instanceof TransactionRollbackError) return false
    throw err
  })
  if (!done) fail('The schedule changed while you were choosing. Please try again.')
  await recordAudit(user, video ? 'channel.slot_added' : 'channel.slot_removed', { type: 'video', id: video?.id ?? block.id, label: video?.title ?? block.name }, `${date} ${blockTimes(block)}`)
  refresh()
  redirect(at.replace('#', `&notice=${encodeURIComponent(video ? `${block.name}: ${video.title}.` : `${block.name} is empty again.`)}#`))
}

/* ---------------- Daily timetable ---------------- */

const text = (max: number) => z.string().transform((s) => s.replace(/\s+/g, ' ').trim()).pipe(z.string().max(max, `Keep names under ${max} characters.`))

export async function saveTimetable(form: FormData): Promise<{ error: string }> {
  const user = await authorize('channel.manage')
  const PATH = '/admin/timetable'
  const all = (k: string) => form.getAll(k).map(String)
  const [ids, times, programmeIds, names, modes] = ['id', 'time', 'programmeId', 'name', 'mode'].map(all) as [string[], string[], string[], string[], string[]]
  if ([times, programmeIds, names, modes].some((x) => x.length !== ids.length) || ids.length > 100) return { error: 'The form was incomplete. Please try again.' }
  const removed = new Set(all('remove'))
  const known = new Map((await loadTimetable()).programmes.map((p) => [p.id, p]))
  const rows: { id: string; startMinute: number; programmeId: string | null; name: string | null; mode: BlockMode }[] = []
  const seen = new Set<number>()
  for (const [i, id] of ids.entries()) {
    const isNew = id === ''
    if (removed.has(id) && !isNew) continue
    if (isNew && !times[i]) continue // the empty "add" row
    const m = parseHm(times[i]!)
    if (m === null || m >= 1440) return { error: 'Enter every start time as HH:MM, for example 18:20.' }
    if (seen.has(m)) return { error: `Two slots start at ${times[i]}. Give each one its own time.` }
    seen.add(m)
    const name = text(80).safeParse(names[i])
    if (!name.success) return { error: name.error.issues[0]!.message }
    const programmeId = programmeIds[i] && known.has(programmeIds[i]!) ? programmeIds[i]! : null
    const mode = BLOCK_MODES.find((x) => x === modes[i])
    if (!mode) return { error: 'Choose what plays in every slot.' }
    if (!programmeId && (mode === 'episode' || mode === 'repeat')) return { error: `Choose a programme for ${times[i]}, or set it to fallback videos.` }
    if (!programmeId && !name.data) return { error: `Give the ${times[i]} slot a programme or a name.` }
    rows.push({ id: isNew ? randomUUID() : id, startMinute: m, programmeId, name: name.data || null, mode })
  }
  if (!rows.length) return { error: 'The timetable needs at least one slot.' }
  if (rows.some((r) => !z.guid().safeParse(r.id).success)) return { error: 'Invalid slot.' }
  const channel = await getChannel()
  await db.transaction(async (tx) => {
    await tx.delete(schema.timetableBlocks).where(eq(schema.timetableBlocks.channelId, channel.id))
    await tx.insert(schema.timetableBlocks).values(rows.map((r) => ({ ...r, channelId: channel.id })))
  })
  await recordAudit(user, 'channel.timetable_updated', { type: 'channel', id: channel.id, label: 'Eye TV' }, `${rows.length} slots`)
  refresh()
  back(PATH, 'notice', 'Timetable saved. The TV guide shows it now. Videos already placed on a day keep their times.')
}

/* ---------------- Programmes ---------------- */

const programmeSchema = z.object({
  name: text(80).refine((s) => s.length >= 2, 'Write the programme’s name.'),
  description: z.string().transform((s) => s.replace(/\s+/g, ' ').trim()).pipe(z.string().min(3, 'Write a short description.').max(300, 'Keep the description under 300 characters.')),
  colour: z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a colour.'),
  position: z.coerce.number().int().min(1).max(200),
})

export async function saveProgramme(form: FormData): Promise<{ error: string }> {
  const user = await authorize('channel.manage')
  const PATH = '/admin/programmes'
  const d = programmeSchema.safeParse(Object.fromEntries(['name', 'description', 'colour', 'position'].map((k) => [k, form.get(k) ?? ''])))
  if (!d.success) return { error: d.error.issues[0]!.message }
  const list = (await loadTimetable()).programmes
  const id = String(form.get('id') ?? '')
  const existing = list.find((p) => p.id === id)
  if (id && !existing) return { error: 'That programme no longer exists.' }
  if (list.some((p) => p.id !== id && p.name.toLowerCase() === d.data.name.toLowerCase())) return { error: 'Another programme already has that name.' }
  const row = { name: d.data.name, description: d.data.description, colour: d.data.colour.toLowerCase(), isNews: form.get('isNews') === 'on', active: form.get('active') === 'on', updatedAt: new Date() }

  const base = slugify(d.data.name).slice(0, 70) || 'programme'
  let slug = base
  for (let n = 2; list.some((p) => p.slug === slug); n++) slug = `${base}-${n}`
  const saved = existing?.id ?? randomUUID()
  const order = list.filter((p) => p.id !== saved).map((p) => p.id)
  order.splice(d.data.position - 1, 0, saved)
  await db.transaction(async (tx) => {
    if (existing) await tx.update(schema.programmes).set(row).where(eq(schema.programmes.id, saved))
    else await tx.insert(schema.programmes).values({ id: saved, slug, ...row })
    for (const [position, pid] of order.entries()) await tx.update(schema.programmes).set({ position }).where(eq(schema.programmes.id, pid))
  })
  await recordAudit(user, 'programme.saved', { type: 'programme', id: saved, label: row.name }, existing ? 'changed' : 'added')
  refresh()
  back(PATH, 'notice', `${row.name} saved.`)
}
