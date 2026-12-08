'use server'

import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { addUpdate, createProject, photosAreFree } from '@/lib/project-data'
import { PROJECT_REF, projectSchema, updateSchema } from '@/lib/projects'
import { RateLimiter } from '@/lib/rate-limit'
import { projectsVisible } from '@/lib/settings'
import { videoIsFree } from '@/lib/videos'

const videoOf = (form: FormData) => (typeof form.get('video') === 'string' ? String(form.get('video')).slice(0, 40) : '')

export type ProjectFormState = { error: string | null; fields: Record<string, string>; values: Record<string, string> }

const projectsPerDay = new RateLimiter(10, 24 * 60 * 60_000)
const updatesPerDay = new RateLimiter(20, 24 * 60 * 60_000)

const PROJECT_FIELDS = ['state', 'council', 'title', 'type', 'locationText', 'latitude', 'longitude', 'accuracy', 'description', 'contractor', 'budget', 'startedOn', 'source'] as const
const EVIDENCE_FIELDS = ['progress', 'note', 'observedAt'] as const

function read(form: FormData, names: readonly string[]) {
  const values: Record<string, string> = {}
  for (const n of names) {
    const v = form.get(n)
    values[n] = typeof v === 'string' ? v.slice(0, 6000) : ''
  }
  values.truthful = form.get('truthful') === 'on' ? 'on' : ''
  const raw: Record<string, unknown> = { ...values, truthful: form.get('truthful') ?? undefined }
  raw.photos = [...new Set(form.getAll('photos').filter((v): v is string => typeof v === 'string'))]
  return { values, raw }
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fields: Record<string, string> = {}
  for (const i of issues) fields[String(i.path[0])] ??= i.message
  return fields
}

/** A citizen logs a government project with what they saw (SRS FR-17, D40). It waits for staff. */
export async function logProject(_prev: ProjectFormState, form: FormData): Promise<ProjectFormState> {
  const me = await getCurrentCitizen()
  if (!me) redirect('/login?next=%2Fprojects%2Fnew')
  const { values, raw } = read(form, [...PROJECT_FIELDS, ...EVIDENCE_FIELDS])
  if (!(await projectsVisible())) return { error: 'Project tracking is not open at the moment.', fields: {}, values }
  const parsed = projectSchema().safeParse(raw)
  if (!parsed.success) return { error: 'Please check the highlighted fields.', fields: fieldErrors(parsed.error.issues), values }
  if (!(await photosAreFree(me.id, parsed.data.photos))) return { error: 'A photo could not be found. Remove it and add it again.', fields: {}, values }
  const videoId = videoOf(form)
  if (videoId && !(await videoIsFree(me.id, videoId))) return { error: 'The video could not be found. Remove it and add it again.', fields: {}, values }
  if (!projectsPerDay.hit(me.id)) return { error: 'You have logged many projects today. Please try again tomorrow.', fields: {}, values }
  const reference = await createProject(me.id, parsed.data, videoId || null)
  if (!reference) return { error: 'Something went wrong. Please try again.', fields: {}, values }
  redirect(`/projects/new?sent=${reference}`)
}

/** New evidence on a published project. It waits for staff. */
export async function sendUpdate(_prev: ProjectFormState, form: FormData): Promise<ProjectFormState> {
  const reference = String(form.get('reference') ?? '')
  const { values, raw } = read(form, EVIDENCE_FIELDS)
  if (!PROJECT_REF.test(reference)) return { error: 'That project was not found.', fields: {}, values }
  const me = await getCurrentCitizen()
  if (!me) redirect(`/login?next=${encodeURIComponent(`/projects/${reference}/update`)}`)
  if (!(await projectsVisible())) return { error: 'Project tracking is not open at the moment.', fields: {}, values }
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(and(eq(schema.projects.reference, reference), eq(schema.projects.review, 'published')))
    .limit(1)
  if (!project) return { error: 'That project was not found.', fields: {}, values }
  const parsed = updateSchema().safeParse(raw)
  if (!parsed.success) return { error: 'Please check the highlighted fields.', fields: fieldErrors(parsed.error.issues), values }
  if (!(await photosAreFree(me.id, parsed.data.photos))) return { error: 'A photo could not be found. Remove it and add it again.', fields: {}, values }
  const videoId = videoOf(form)
  if (videoId && !(await videoIsFree(me.id, videoId))) return { error: 'The video could not be found. Remove it and add it again.', fields: {}, values }
  if (!updatesPerDay.hit(me.id)) return { error: 'You have sent many updates today. Please try again tomorrow.', fields: {}, values }
  await addUpdate(me.id, project.id, parsed.data, videoId || null)
  redirect(`/projects/${reference}?msg=update_sent`)
}
