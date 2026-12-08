import { and, eq, isNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { jsonError, sameOrigin } from '@/lib/http'
import { removeFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

/** Remove a photo from a report that has not been sent yet. Sent reports keep their photos. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  const me = await getCurrentCitizen()
  if (!me) return jsonError('Please sign in again.', 401)
  const { id } = await params
  const where = and(eq(schema.reportMedia.id, id), eq(schema.reportMedia.citizenId, me.id), isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId))
  const [row] = await db.select().from(schema.reportMedia).where(where).limit(1)
  if (!row) return jsonError('Not found', 404)
  await db.delete(schema.reportMedia).where(where)
  if (row.storageKey) await removeFile(row.storageKey)
  return new Response(null, { status: 204 })
}
