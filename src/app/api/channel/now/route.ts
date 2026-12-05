import { jsonError } from '@/lib/http'
import { getPublicNow } from '@/lib/channel-public'

export const dynamic = 'force-dynamic'

/**
 * What is on the Eye TV channel right now (FR-14.6, FR-14.14). Same answer for every viewer, so a CDN or
 * reverse proxy may hold it briefly. Playback tokens are short-lived and limited to the item on air.
 */
export async function GET() {
  try {
    const body = await getPublicNow()
    // Never cache past the moment the answer stops being true.
    const ttl = Math.max(0, Math.min(2, Math.floor((body.validUntil - Date.now()) / 1000)))
    return Response.json(body, { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0` } })
  } catch (err) {
    console.error('[channel] now failed', err instanceof Error ? err.message : err)
    return jsonError('The channel is temporarily unavailable.', 503)
  }
}
