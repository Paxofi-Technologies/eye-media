import { getCurrentCitizen } from '@/lib/citizen-auth'
import { jsonError, sameOrigin } from '@/lib/http'
import { VideoError, completeVideoUpload } from '@/lib/videos'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Asked by the browser after the last chunk, until Mux has made the video (it may still be processing). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  const me = await getCurrentCitizen()
  if (!me) return jsonError('Please sign in again.', 401)
  const { id } = await params
  if (!UUID.test(id)) return jsonError('Video not found.', 404)
  try {
    return Response.json({ ready: await completeVideoUpload(id, me.id) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    if (e instanceof VideoError) return jsonError(e.message, e.status)
    throw e
  }
}
