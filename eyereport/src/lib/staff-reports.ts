import 'server-only'
import { and, asc, count, desc, eq, inArray, like, or, type SQL } from 'drizzle-orm'
import { db, schema } from '@/db'
import { QUEUE_TABS, type QueueTab } from './moderation'
import type { ReportStatus } from '@/db/schema'

export const QUEUE_PAGE_SIZE = 50

export type QueueFilter = { tab: QueueTab; category?: string; state?: string; q?: string; page: number }

function where(f: Omit<QueueFilter, 'page'>, withTab = true): SQL | undefined {
  const parts: (SQL | undefined)[] = []
  if (withTab && f.tab !== 'all') parts.push(inArray(schema.reports.status, [...QUEUE_TABS[f.tab].statuses] as ReportStatus[]))
  if (f.category) parts.push(eq(schema.reportCategories.slug, f.category))
  if (f.state) parts.push(eq(schema.reports.state, f.state))
  const q = f.q?.trim().slice(0, 80)
  if (q) {
    const esc = q.replace(/[\\%_]/g, (c) => `\\${c}`)
    parts.push(or(eq(schema.reports.reference, q.toUpperCase()), like(schema.reports.title, `%${esc}%`)))
  }
  return parts.length ? and(...parts) : undefined
}

/** The review queue. Open reports oldest first (first in, first reviewed); other tabs newest first. */
export async function queue(f: QueueFilter) {
  const rows = await db
    .select({
      reference: schema.reports.reference,
      title: schema.reports.title,
      status: schema.reports.status,
      state: schema.reports.state,
      area: schema.reports.area,
      createdAt: schema.reports.createdAt,
      category: schema.reportCategories.name,
      group: schema.reportCategories.groupKey,
      reviewer: schema.staffUsers.name,
    })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .leftJoin(schema.staffUsers, eq(schema.staffUsers.id, schema.reports.reviewerId))
    .where(where(f))
    .orderBy(f.tab === 'open' ? asc(schema.reports.createdAt) : desc(schema.reports.createdAt))
    .limit(QUEUE_PAGE_SIZE + 1)
    .offset((f.page - 1) * QUEUE_PAGE_SIZE)
  return { rows: rows.slice(0, QUEUE_PAGE_SIZE), more: rows.length > QUEUE_PAGE_SIZE }
}

/** How many reports are in each status, with the same category/state/search filters. */
export async function statusCounts(f: Omit<QueueFilter, 'page' | 'tab'>) {
  const rows = await db
    .select({ status: schema.reports.status, n: count() })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .where(where({ ...f, tab: 'all' }, false))
    .groupBy(schema.reports.status)
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<ReportStatus, number>>
}

export function categories() {
  return db
    .select({ slug: schema.reportCategories.slug, name: schema.reportCategories.name })
    .from(schema.reportCategories)
    .orderBy(asc(schema.reportCategories.sortOrder))
}

/** Everything staff need about one report: the report, its reporter, photos, conversation and history. */
export async function staffReport(reference: string) {
  const [row] = await db
    .select({
      r: schema.reports,
      category: schema.reportCategories.name,
      citizen: { id: schema.citizens.id, name: schema.citizens.name, phone: schema.citizens.phone, email: schema.citizens.email, createdAt: schema.citizens.createdAt },
      reviewer: schema.staffUsers.name,
    })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .innerJoin(schema.citizens, eq(schema.citizens.id, schema.reports.citizenId))
    .leftJoin(schema.staffUsers, eq(schema.staffUsers.id, schema.reports.reviewerId))
    .where(eq(schema.reports.reference, reference))
    .limit(1)
  if (!row) return null
  const [photos, messages, history, duplicateOf, reporterReports] = await Promise.all([
    db
      .select({ id: schema.reportMedia.id })
      .from(schema.reportMedia)
      .where(and(eq(schema.reportMedia.reportId, row.r.id), eq(schema.reportMedia.kind, 'photo')))
      .orderBy(asc(schema.reportMedia.sortOrder)),
    db.select().from(schema.reportMessages).where(eq(schema.reportMessages.reportId, row.r.id)).orderBy(asc(schema.reportMessages.createdAt)),
    db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.targetType, 'report'), eq(schema.auditLog.targetId, row.r.id)))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(100),
    row.r.duplicateOfId
      ? db.select({ reference: schema.reports.reference, title: schema.reports.title }).from(schema.reports).where(eq(schema.reports.id, row.r.duplicateOfId)).limit(1)
      : Promise.resolve([]),
    db.select({ n: count() }).from(schema.reports).where(eq(schema.reports.citizenId, row.citizen.id)),
  ])
  return {
    ...row.r,
    category: row.category,
    reviewer: row.reviewer,
    citizen: row.citizen,
    reporterReportCount: reporterReports[0]?.n ?? 0,
    photos,
    messages,
    history,
    duplicateOf: duplicateOf[0] ?? null,
  }
}

/** Messages the reporter may see (not internal notes), oldest first. */
export function citizenMessages(reportId: string) {
  return db
    .select({ id: schema.reportMessages.id, author: schema.reportMessages.author, body: schema.reportMessages.body, createdAt: schema.reportMessages.createdAt })
    .from(schema.reportMessages)
    .where(and(eq(schema.reportMessages.reportId, reportId), eq(schema.reportMessages.internal, false)))
    .orderBy(asc(schema.reportMessages.createdAt))
}
