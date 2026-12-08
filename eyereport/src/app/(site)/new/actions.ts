'use server'

import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { RateLimiter } from '@/lib/rate-limit'
import { clientIp, hashIp } from '@/lib/request'
import { newReference, reportSchema } from '@/lib/report-validation'
import { videoIsFree } from '@/lib/videos'

const perHour = new RateLimiter(10, 60 * 60_000)
const perDay = new RateLimiter(30, 24 * 60 * 60_000)

export type ReportFormState = {
  error: string | null
  fields: Record<string, string>
  // What the citizen typed, so the form keeps it when something needs fixing.
  values: Record<string, string>
}

const FIELDS = ['category', 'title', 'description', 'occurredAt', 'state', 'council', 'area', 'locationText', 'pollingUnit', 'latitude', 'longitude', 'accuracy'] as const

export async function createReport(_prev: ReportFormState, form: FormData): Promise<ReportFormState> {
  const me = await getCurrentCitizen()
  if (!me) redirect('/login?next=%2Fnew')

  const raw: Record<string, unknown> = {}
  for (const f of FIELDS) {
    const v = form.get(f)
    raw[f] = typeof v === 'string' ? v.slice(0, 6000) : ''
  }
  const values = { ...(raw as Record<string, string>), showName: form.get('showName') === 'on' ? 'on' : '', truthful: form.get('truthful') === 'on' ? 'on' : '' }
  raw.showName = form.get('showName')
  raw.truthful = form.get('truthful')
  raw.photos = [...new Set(form.getAll('photos').filter((v): v is string => typeof v === 'string'))]

  const parsed = reportSchema().safeParse(raw)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message
    return { error: 'Please check the highlighted fields.', fields, values }
  }
  const r = parsed.data

  const [category] = await db
    .select({ id: schema.reportCategories.id })
    .from(schema.reportCategories)
    .where(and(eq(schema.reportCategories.slug, r.category), eq(schema.reportCategories.active, true)))
    .limit(1)
  if (!category) return { error: 'Please check the highlighted fields.', fields: { category: 'Choose what kind of incident this is.' }, values }

  // Photos must be this citizen's own, and not already part of another report.
  if (r.photos.length) {
    const owned = await db
      .select({ id: schema.reportMedia.id })
      .from(schema.reportMedia)
      .where(and(inArray(schema.reportMedia.id, r.photos), eq(schema.reportMedia.kind, 'photo'), eq(schema.reportMedia.citizenId, me.id), isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId)))
    if (owned.length !== r.photos.length) return { error: 'A photo could not be found. Remove it and add it again.', fields: {}, values }
  }
  // One video, already received by Mux (D42).
  const videoId = typeof form.get('video') === 'string' ? String(form.get('video')).slice(0, 40) : ''
  if (videoId && !(await videoIsFree(me.id, videoId))) return { error: 'The video could not be found. Remove it and add it again.', fields: {}, values }

  if (!perHour.hit(me.id) || !perDay.hit(me.id)) {
    return { error: 'You have sent many reports in a short time. Please wait a while before sending another.', fields: {}, values }
  }

  const id = randomUUID()
  const ipHash = hashIp(await clientIp())
  let reference = ''
  for (let attempt = 0; attempt < 5 && !reference; attempt++) {
    const candidate = newReference()
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.reports).values({
          id,
          reference: candidate,
          citizenId: me.id,
          categoryId: category.id,
          title: r.title,
          description: r.description,
          occurredAt: r.occurredAt,
          state: r.state,
          council: r.council,
          area: r.area,
          locationText: r.locationText,
          pollingUnit: r.pollingUnit,
          latitude: r.latitude == null ? null : String(r.latitude),
          longitude: r.longitude == null ? null : String(r.longitude),
          locationAccuracyM: r.accuracy,
          showName: r.showName,
          ipHash,
        })
        for (const [i, photoId] of [...r.photos, ...(videoId ? [videoId] : [])].entries()) {
          await tx
            .update(schema.reportMedia)
            .set({ reportId: id, sortOrder: i })
            .where(and(eq(schema.reportMedia.id, photoId), eq(schema.reportMedia.citizenId, me.id), isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId)))
        }
      })
      reference = candidate
    } catch (e) {
      // Only a clash on the reference number is worth another try.
      if (!String((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code).includes('ER_DUP_ENTRY')) throw e
    }
  }
  if (!reference) return { error: 'Something went wrong while sending your report. Please try again.', fields: {}, values }
  redirect(`/reports/${reference}?sent=1`)
}
