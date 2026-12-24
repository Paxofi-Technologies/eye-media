import { z } from 'zod'
import { jsonError } from '@/lib/http'
import { getOnAir } from '@/lib/on-air-server'

export const dynamic = 'force-dynamic'

/** The logo and lower third to draw over a player (D24). Same answer for every viewer, so a CDN may hold it briefly. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const event = q.get('event')
  if (event !== null && !z.uuid().safeParse(event).success) return jsonError('Unknown event.', 400)
  try {
    const body = await getOnAir({ channel: q.get('channel') === '1', eventId: event })
    return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=2, stale-while-revalidate=0' } })
  } catch (err) {
    console.error('[on-air] failed', err instanceof Error ? err.message : err)
    return jsonError('Graphics are temporarily unavailable.', 503)
  }
}
