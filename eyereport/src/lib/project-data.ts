import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, inArray, isNull, ne, type SQL } from 'drizzle-orm'
import { db, schema } from '@/db'
import { currentProgress, newProjectReference, type Progress, type ProjectInput, type ProjectType, type UpdateInput } from './projects'

const p = schema.projects
const u = schema.projectUpdates
const m = schema.reportMedia
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export const PROJECTS_PAGE_SIZE = 20

/** Whether every photo is this citizen's own upload and not yet part of a report or update. */
export async function photosAreFree(citizenId: string, photos: string[]): Promise<boolean> {
  if (!photos.length) return true
  const owned = await db
    .select({ id: m.id })
    .from(m)
    .where(and(inArray(m.id, photos), eq(m.kind, 'photo'), eq(m.citizenId, citizenId), isNull(m.reportId), isNull(m.projectUpdateId)))
  return owned.length === photos.length
}

async function insertUpdate(tx: Tx, citizenId: string, projectId: string, e: UpdateInput, videoId?: string | null) {
  const updateId = randomUUID()
  await tx.insert(u).values({ id: updateId, projectId, citizenId, progress: e.progress, note: e.note, observedAt: e.observedAt })
  for (const [i, photoId] of [...e.photos, ...(videoId ? [videoId] : [])].entries()) {
    await tx
      .update(m)
      .set({ projectUpdateId: updateId, sortOrder: i })
      .where(and(eq(m.id, photoId), eq(m.citizenId, citizenId), isNull(m.reportId), isNull(m.projectUpdateId)))
  }
  return updateId
}

/** Logs a project with its first evidence. Both wait for staff. Returns the reference, or null if none was free. */
export async function createProject(citizenId: string, v: ProjectInput, videoId?: string | null): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newProjectReference()
    const id = randomUUID()
    try {
      await db.transaction(async (tx) => {
        await tx.insert(p).values({
          id,
          reference,
          citizenId,
          state: v.state,
          council: v.council,
          title: v.title,
          type: v.type,
          locationText: v.locationText,
          latitude: v.latitude == null ? null : String(v.latitude),
          longitude: v.longitude == null ? null : String(v.longitude),
          locationAccuracyM: v.accuracy,
          description: v.description,
          contractor: v.contractor,
          budget: v.budget,
          startedOn: v.startedOn,
          source: v.source,
        })
        await insertUpdate(tx, citizenId, id, v, videoId)
      })
      return reference
    } catch (e) {
      if (!String((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code).includes('ER_DUP_ENTRY')) throw e
    }
  }
  return null
}

export async function addUpdate(citizenId: string, projectId: string, e: UpdateInput, videoId?: string | null) {
  await db.transaction((tx) => insertUpdate(tx, citizenId, projectId, e, videoId))
}

/** Sets a project's status from its latest approved evidence (D40). */
export async function recomputeProgress(tx: Tx | typeof db, projectId: string) {
  const approved = await tx
    .select({ progress: u.progress, observedAt: u.observedAt, createdAt: u.createdAt })
    .from(u)
    .where(and(eq(u.projectId, projectId), eq(u.review, 'approved')))
  const latest = currentProgress(approved)
  await tx
    .update(p)
    .set({ progress: latest?.progress ?? null, progressAt: latest?.observedAt ?? null, updatedAt: new Date() })
    .where(eq(p.id, projectId))
}

async function photosOf(updateIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (!updateIds.length) return out
  const rows = await db
    .select({ id: m.id, updateId: m.projectUpdateId })
    .from(m)
    .where(and(inArray(m.projectUpdateId, updateIds), eq(m.kind, 'photo')))
    .orderBy(asc(m.sortOrder))
  for (const r of rows) if (r.updateId) out.set(r.updateId, [...(out.get(r.updateId) ?? []), r.id])
  return out
}

/* ------------------------------- public ------------------------------- */

export type ProjectFilter = { state?: string; councils?: string[]; type?: ProjectType; progress?: Progress; page?: number }

function publicWhere(f: ProjectFilter): SQL {
  const parts: SQL[] = [eq(p.review, 'published')]
  if (f.state) parts.push(eq(p.state, f.state))
  if (f.councils?.length) parts.push(inArray(p.council, f.councils))
  if (f.type) parts.push(eq(p.type, f.type))
  if (f.progress) parts.push(eq(p.progress, f.progress))
  return and(...parts)!
}

/** Published projects, most recently changed first, with one photo from their latest approved evidence. */
export async function publicProjects(f: ProjectFilter) {
  const page = Math.max(1, Math.min(500, f.page ?? 1))
  const rows = await db
    .select({
      id: p.id,
      reference: p.reference,
      title: p.title,
      type: p.type,
      state: p.state,
      council: p.council,
      locationText: p.locationText,
      progress: p.progress,
      progressAt: p.progressAt,
    })
    .from(p)
    .where(publicWhere(f))
    .orderBy(desc(p.progressAt), desc(p.publishedAt))
    .limit(PROJECTS_PAGE_SIZE + 1)
    .offset((page - 1) * PROJECTS_PAGE_SIZE)
  const items = rows.slice(0, PROJECTS_PAGE_SIZE)
  const ids = items.map((x) => x.id)
  const thumbs = new Map<string, string>()
  if (ids.length) {
    const photos = await db
      .select({ id: m.id, projectId: u.projectId })
      .from(m)
      .innerJoin(u, eq(u.id, m.projectUpdateId))
      .where(and(inArray(u.projectId, ids), eq(u.review, 'approved'), eq(m.kind, 'photo')))
      .orderBy(desc(u.observedAt), asc(m.sortOrder))
    for (const x of photos) if (!thumbs.has(x.projectId)) thumbs.set(x.projectId, x.id)
  }
  return { items: items.map((x) => ({ ...x, photo: thumbs.get(x.id) ?? null })), page, hasMore: rows.length > PROJECTS_PAGE_SIZE }
}

export type ProjectItem = Awaited<ReturnType<typeof publicProjects>>['items'][number]

/** Counts of published projects by status, for a council or everywhere. */
export async function progressCounts(f: Omit<ProjectFilter, 'progress' | 'page'>) {
  const rows = await db.select({ progress: p.progress, n: count() }).from(p).where(publicWhere(f)).groupBy(p.progress)
  return Object.fromEntries(rows.map((r) => [r.progress ?? 'none', Number(r.n)])) as Partial<Record<Progress | 'none', number>>
}

/**
 * A published project with its approved evidence, newest first. A merged project gives the reference it was merged
 * into, so its old address still leads somewhere.
 */
export async function publicProject(reference: string) {
  const [row] = await db.select().from(p).where(eq(p.reference, reference)).limit(1)
  if (!row) return null
  if (row.review === 'merged' && row.mergedIntoId) {
    const [to] = await db.select({ reference: p.reference }).from(p).where(eq(p.id, row.mergedIntoId)).limit(1)
    return to ? ({ mergedInto: to.reference } as const) : null
  }
  if (row.review !== 'published') return null
  const updates = await db
    .select({ id: u.id, progress: u.progress, note: u.note, observedAt: u.observedAt })
    .from(u)
    .where(and(eq(u.projectId, row.id), eq(u.review, 'approved')))
    .orderBy(desc(u.observedAt), desc(u.createdAt))
  const photos = await photosOf(updates.map((x) => x.id))
  return { project: row, updates: updates.map((x) => ({ ...x, photos: photos.get(x.id) ?? [] })) }
}

/** What this citizen has logged or sent, with where each stands. */
export async function myProjectActivity(citizenId: string) {
  return db
    .select({ reference: p.reference, title: p.title, projectReview: p.review, projectNote: p.reviewNote, review: u.review, reviewNote: u.reviewNote, progress: u.progress, createdAt: u.createdAt })
    .from(u)
    .innerJoin(p, eq(p.id, u.projectId))
    .where(eq(u.citizenId, citizenId))
    .orderBy(desc(u.createdAt))
    .limit(50)
}

/* -------------------------------- staff -------------------------------- */

/** New projects, and new evidence on published projects, oldest first. */
export async function projectQueue() {
  const [newProjects, newUpdates] = await Promise.all([
    db
      .select({ reference: p.reference, title: p.title, type: p.type, state: p.state, council: p.council, createdAt: p.createdAt })
      .from(p)
      .where(eq(p.review, 'pending'))
      .orderBy(asc(p.createdAt))
      .limit(200),
    db
      .select({ id: u.id, reference: p.reference, title: p.title, state: p.state, council: p.council, progress: u.progress, createdAt: u.createdAt })
      .from(u)
      .innerJoin(p, eq(p.id, u.projectId))
      .where(and(eq(u.review, 'pending'), eq(p.review, 'published')))
      .orderBy(asc(u.createdAt))
      .limit(200),
  ])
  return { newProjects, newUpdates }
}

export async function projectQueueCount(): Promise<number> {
  const q = await projectQueue()
  return q.newProjects.length + q.newUpdates.length
}

/** Everything about a project for staff, all evidence included. */
export async function staffProject(reference: string) {
  const [row] = await db.select().from(p).where(eq(p.reference, reference)).limit(1)
  if (!row) return null
  const updates = await db
    .select({
      id: u.id,
      progress: u.progress,
      note: u.note,
      observedAt: u.observedAt,
      createdAt: u.createdAt,
      review: u.review,
      reviewNote: u.reviewNote,
      citizenId: u.citizenId,
    })
    .from(u)
    .where(eq(u.projectId, row.id))
    .orderBy(desc(u.observedAt), desc(u.createdAt))
  const photos = await photosOf(updates.map((x) => x.id))
  const [mergedInto] = row.mergedIntoId ? await db.select({ reference: p.reference }).from(p).where(eq(p.id, row.mergedIntoId)).limit(1) : []
  const others = await db
    .select({ reference: p.reference, title: p.title })
    .from(p)
    .where(and(eq(p.state, row.state), eq(p.council, row.council), eq(p.review, 'published'), ne(p.id, row.id)))
    .orderBy(asc(p.title))
    .limit(100)
  return { project: row, updates: updates.map((x) => ({ ...x, photos: photos.get(x.id) ?? [] })), mergedInto: mergedInto?.reference ?? null, others }
}

/** Names and contact details of the people who sent a project and its evidence. Callers log the look. */
export async function contributors(citizenIds: string[]) {
  if (!citizenIds.length) return new Map<string, { name: string; phone: string; email: string }>()
  const rows = await db
    .select({ id: schema.citizens.id, name: schema.citizens.name, phone: schema.citizens.phone, email: schema.citizens.email })
    .from(schema.citizens)
    .where(inArray(schema.citizens.id, [...new Set(citizenIds)]))
  return new Map(rows.map((r) => [r.id, r]))
}
