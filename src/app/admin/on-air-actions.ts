'use server'

import { randomUUID } from 'node:crypto'
import { and, count, eq, isNotNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '@/db'
import { recordAudit } from '@/lib/audit'
import { authorize } from '@/lib/auth'
import { getBrand, readUpload, removeBrandImage, saveBrandImage } from '@/lib/brand'
import { getChannel } from '@/lib/channel'
import { CHANNEL_SCOPE, KIND_LABELS, graphicSchema, isOnAir, logoSchema } from '@/lib/on-air'
import { revalidatePath } from '@/lib/revalidate'

export type OnAirResult = { ok: boolean; message: string | null; at?: number }

const MAX_PER_SCOPE = 60
const done = (message: string): OnAirResult => ({ ok: true, message, at: Date.now() })
const fail = (message: string): OnAirResult => ({ ok: false, message, at: Date.now() })

/** The channel's graphics need channel.manage; a live event's need live.manage. */
async function scopeFor(scope: string) {
  if (scope === CHANNEL_SCOPE) return { user: await authorize('channel.manage'), title: 'Eye TV channel', live: true }
  const user = await authorize('live.manage')
  if (!z.uuid().safeParse(scope).success) return null
  const event = await db.query.liveEvents.findFirst({ where: eq(schema.liveEvents.id, scope), columns: { title: true, status: true } })
  return event ? { user, title: event.title, live: event.status === 'live' } : null
}

function refresh(scope: string) {
  revalidatePath(scope === CHANNEL_SCOPE ? '/admin/on-air' : `/admin/live/${scope}`)
}

/** Puts one graphic on air and takes any other in the same scope off, in one step. */
async function show(scope: string, id: string, holdSeconds: number) {
  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(schema.onAirGraphics)
      .set({ shownAt: null, hideAt: null })
      .where(and(eq(schema.onAirGraphics.scope, scope), ne(schema.onAirGraphics.id, id), isNotNull(schema.onAirGraphics.shownAt)))
    await tx
      .update(schema.onAirGraphics)
      .set({ shownAt: now, hideAt: holdSeconds ? new Date(now.getTime() + holdSeconds * 1000) : null })
      .where(eq(schema.onAirGraphics.id, id))
  })
}

/** Adds a lower third or corrects an existing one (a correction shows at once if it is on air). */
export async function saveGraphic(_prev: OnAirResult, form: FormData): Promise<OnAirResult> {
  const id = form.get('id') ? z.uuid().safeParse(form.get('id')) : null
  if (id && !id.success) return fail('That lower third no longer exists.')
  const existing = id ? await db.query.onAirGraphics.findFirst({ where: eq(schema.onAirGraphics.id, id.data) }) : null
  if (id && !existing) {
    await authorize('live.manage')
    return fail('That lower third no longer exists.')
  }
  const scope = existing?.scope ?? String(form.get('scope') ?? '')
  const target = await scopeFor(scope)
  if (!target) return fail('That live event no longer exists.')

  const parsed = graphicSchema.safeParse({ kind: form.get('kind'), line1: form.get('line1') ?? '', line2: form.get('line2') ?? '', holdSeconds: form.get('holdSeconds') ?? 0 })
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the wording and try again.')
  const v = parsed.data
  const text = `${KIND_LABELS[v.kind]}: ${[v.line1, v.line2].filter(Boolean).join(' / ')}`

  if (existing) {
    await db.update(schema.onAirGraphics).set(v).where(eq(schema.onAirGraphics.id, existing.id))
    if (isOnAir(existing, Date.now())) await recordAudit(target.user, 'graphics.shown', { type: 'graphic', id: existing.id, label: target.title }, `Corrected on air. ${text}`)
    refresh(scope)
    return done('Saved.')
  }

  const [row] = await db.select({ n: count() }).from(schema.onAirGraphics).where(eq(schema.onAirGraphics.scope, scope))
  if ((row?.n ?? 0) >= MAX_PER_SCOPE) return fail(`There are already ${MAX_PER_SCOPE} lower thirds here. Delete some first.`)
  const showNow = form.get('intent') === 'show'
  if (showNow && !target.live) return fail('This event is not live yet. Save the lower third now and show it once you are on air.')
  const newId = randomUUID()
  await db.insert(schema.onAirGraphics).values({ id: newId, scope, ...v })
  if (showNow) {
    await show(scope, newId, v.holdSeconds)
    await recordAudit(target.user, 'graphics.shown', { type: 'graphic', id: newId, label: target.title }, text)
  }
  refresh(scope)
  return done(showNow ? 'On air.' : 'Saved to the list.')
}

export async function controlGraphic(_prev: OnAirResult, form: FormData): Promise<OnAirResult> {
  const parsed = z.object({ id: z.uuid(), intent: z.enum(['show', 'hide', 'delete']) }).safeParse({ id: form.get('id'), intent: form.get('intent') })
  const row = parsed.success ? await db.query.onAirGraphics.findFirst({ where: eq(schema.onAirGraphics.id, parsed.data.id) }) : null
  if (!parsed.success || !row) {
    await authorize('live.manage')
    return fail('That lower third no longer exists.')
  }
  const target = await scopeFor(row.scope)
  if (!target) return fail('That live event no longer exists.')
  const audit = { type: 'graphic', id: row.id, label: target.title }
  const text = `${KIND_LABELS[row.kind]}: ${[row.line1, row.line2].filter(Boolean).join(' / ')}`
  const wasOnAir = isOnAir(row, Date.now())

  if (parsed.data.intent === 'show') {
    if (!target.live) return fail('This event is not live yet. Show it once you are on air.')
    await show(row.scope, row.id, row.holdSeconds)
    await recordAudit(target.user, 'graphics.shown', audit, text)
  } else {
    if (parsed.data.intent === 'delete') await db.delete(schema.onAirGraphics).where(eq(schema.onAirGraphics.id, row.id))
    else await db.update(schema.onAirGraphics).set({ shownAt: null, hideAt: null }).where(eq(schema.onAirGraphics.id, row.id))
    if (wasOnAir) await recordAudit(target.user, 'graphics.hidden', audit, text)
  }
  refresh(row.scope)
  return done({ show: 'On air.', hide: 'Off air.', delete: 'Deleted.' }[parsed.data.intent])
}

export async function saveLogo(_prev: OnAirResult, form: FormData): Promise<OnAirResult> {
  const user = await authorize('channel.manage')
  const on = (k: string) => form.get(k) === 'on'
  const parsed = logoSchema.safeParse({
    logoOn: on('logoOn'),
    logoLook: form.get('logoLook'),
    logoCorner: form.get('logoCorner'),
    logoSize: form.get('logoSize'),
    logoOpacity: form.get('logoOpacity'),
    autoNowNext: on('autoNowNext'),
    burnLogo: on('burnLogo'),
  })
  if (!parsed.success) return fail('Check the logo settings and try again.')
  const channel = await getChannel()
  await db.update(schema.channels).set({ ...parsed.data, updatedAt: new Date() }).where(eq(schema.channels.id, channel.id))
  const v = parsed.data
  await recordAudit(user, 'graphics.settings', { type: 'channel', id: channel.id, label: channel.name }, `Logo ${v.logoOn ? `on, ${v.logoLook}, ${v.logoCorner}, size ${v.logoSize}, strength ${v.logoOpacity}%` : 'off'}; now/next ${v.autoNowNext ? 'automatic' : 'off'}; stamped into new live streams: ${v.burnLogo ? 'yes' : 'no'}`)
  revalidatePath('/admin/on-air')
  return done('Saved. Viewers see the change within a few seconds.')
}

/** Replaces the Eye TV logo or the small symbol, or goes back to the built-in one (intent "remove"). */
export async function saveBrand(_prev: OnAirResult, form: FormData): Promise<OnAirResult> {
  const user = await authorize('channel.manage')
  const kind = z.enum(['logo', 'symbol']).safeParse(form.get('kind'))
  if (!kind.success) return fail('Choose which image to change.')
  const name = kind.data === 'logo' ? 'Logo' : 'Symbol'
  const subject = { type: 'brand', id: kind.data, label: `Eye TV ${kind.data}` }

  if (form.get('intent') === 'remove') {
    if (!(await getBrand())[kind.data]) return done(`${name}: the built-in one is already in use.`)
    await removeBrandImage(kind.data)
    await recordAudit(user, 'graphics.logo', subject, `${name}: back to the built-in one`)
    revalidatePath('/', 'layout')
    return done(`${name}: the built-in one is back.`)
  }
  const image = await readUpload(form.get('image'))
  if ('error' in image) return fail(image.error)
  await saveBrandImage(kind.data, image)
  await recordAudit(user, 'graphics.logo', subject, `${name}: new image, ${image.width} × ${image.height}`)
  revalidatePath('/', 'layout')
  return done(`${name} replaced. Viewers see it within a few seconds; open pages show it in the menu after a reload.`)
}
