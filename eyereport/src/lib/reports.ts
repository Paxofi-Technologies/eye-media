import 'server-only'
import { and, asc, desc, eq } from 'drizzle-orm'
import { db, schema } from '@/db'

/** The citizen's own reports, newest first. */
export function myReports(citizenId: string) {
  return db
    .select({
      reference: schema.reports.reference,
      title: schema.reports.title,
      status: schema.reports.status,
      state: schema.reports.state,
      createdAt: schema.reports.createdAt,
      category: schema.reportCategories.name,
    })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .where(eq(schema.reports.citizenId, citizenId))
    .orderBy(desc(schema.reports.createdAt))
    .limit(200)
}

/** One of the citizen's own reports, by reference. Someone else's reference finds nothing. */
export async function myReport(citizenId: string, reference: string) {
  const [report] = await db
    .select({ r: schema.reports, category: schema.reportCategories.name })
    .from(schema.reports)
    .innerJoin(schema.reportCategories, eq(schema.reportCategories.id, schema.reports.categoryId))
    .where(and(eq(schema.reports.citizenId, citizenId), eq(schema.reports.reference, reference)))
    .limit(1)
  if (!report) return null
  const photos = await db
    .select({ id: schema.reportMedia.id })
    .from(schema.reportMedia)
    .where(and(eq(schema.reportMedia.reportId, report.r.id), eq(schema.reportMedia.kind, 'photo')))
    .orderBy(asc(schema.reportMedia.sortOrder))
  return { ...report.r, category: report.category, photos }
}
