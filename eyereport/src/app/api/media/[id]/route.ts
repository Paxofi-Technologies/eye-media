import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { PUBLIC_STATUSES } from '@/lib/moderation'
import { can } from '@/lib/rbac'
import { getCurrentStaff } from '@/lib/staff-auth'
import { readStored } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * A report photo: for anyone once its report is public (Published, Forwarded, Resolved), or once its project update
 * and project are published (D40); otherwise only for the
 * citizen who took it and for staff reviewing reports. Anyone else gets 404, so ids reveal nothing.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  if (!UUID.test(id)) return notFound()
  const [row] = await db
    .select({
      key: schema.reportMedia.storageKey,
      type: schema.reportMedia.mimeType,
      citizenId: schema.reportMedia.citizenId,
      reportId: schema.reportMedia.reportId,
      reportStatus: schema.reports.status,
      updateId: schema.reportMedia.projectUpdateId,
      updateReview: schema.projectUpdates.review,
      projectReview: schema.projects.review,
    })
    .from(schema.reportMedia)
    .leftJoin(schema.reports, eq(schema.reports.id, schema.reportMedia.reportId))
    .leftJoin(schema.projectUpdates, eq(schema.projectUpdates.id, schema.reportMedia.projectUpdateId))
    .leftJoin(schema.projects, eq(schema.projects.id, schema.projectUpdates.projectId))
    .where(and(eq(schema.reportMedia.id, id), eq(schema.reportMedia.kind, 'photo')))
    .limit(1)
  if (!row?.key) return notFound()
  // Project evidence (D40) is public once both the update and its project are published.
  const isPublic =
    (!!row.reportStatus && PUBLIC_STATUSES.includes(row.reportStatus)) || (row.updateReview === 'approved' && row.projectReview === 'published')
  if (!isPublic) {
    const staff = await getCurrentStaff()
    const asStaff = !!staff && !staff.mustChangePassword && can(staff.role, 'queue.view')
    // Staff see photos of sent reports only, not a citizen's half-finished uploads.
    const allowed = asStaff ? !!(row.reportId || row.updateId) : (await getCurrentCitizen())?.id === row.citizenId
    if (!allowed) return notFound()
  }
  if (!row?.key) return notFound()
  try {
    const bytes = await readStored(row.key)
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': row.type,
        'Cache-Control': isPublic ? 'public, max-age=300' : 'private, max-age=3600',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  } catch {
    return notFound()
  }
}
