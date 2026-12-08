import { z } from 'zod'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { jsonError, sameOrigin } from '@/lib/http'
import { RateLimiter } from '@/lib/rate-limit'
import { VideoError, startVideoUpload } from '@/lib/videos'

export const dynamic = 'force-dynamic'

const perCitizen = new RateLimiter(15, 24 * 60 * 60_000)
const body = z.object({ size: z.number().int().positive() })

/** Starts a video upload straight to Mux for the signed-in citizen (D42). Returns our id and Mux's upload URL. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  const me = await getCurrentCitizen()
  if (!me) return jsonError('Please sign in again.', 401)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return jsonError('Invalid request.', 400)
  if (!perCitizen.hit(me.id)) return jsonError('Too many videos today. Please try again tomorrow.', 429)
  try {
    return Response.json(await startVideoUpload(me.id, parsed.data.size), { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    if (e instanceof VideoError) return jsonError(e.message, e.status)
    throw e
  }
}
