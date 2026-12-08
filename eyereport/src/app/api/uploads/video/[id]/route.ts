import { and, eq, isNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { jsonError, sameOrigin } from '@/lib/http'
import { removeFromMux } from '@/lib/videos'

export const dynamic = 'force-dynamic'

/** Removes a video the citizen has not sent yet, from Mux too. Sent reports keep their videos. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  const me = await getCurrentCitizen()
  if (!me) return jsonError('Please sign in again.', 401)
  const { id } = await params
  const m = schema.reportMedia
  const where = and(eq(m.id, id), eq(m.citizenId, me.id), eq(m.kind, 'video'), isNull(m.reportId), isNull(m.projectUpdateId))
  const [row] = await db.select().from(m).where(where).limit(1)
  if (!row) return jsonError('Not found', 404)
  // If Mux cannot be reached now, the daily clean-up removes it later.
  if (await removeFromMux(row)) await db.delete(m).where(where)
  return new Response(null, { status: 204 })
}
