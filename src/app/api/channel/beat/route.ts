import { clientIp, hashIp } from '@/lib/auth'
import { getPublicNow } from '@/lib/channel-public'
import { jsonError, sameOrigin } from '@/lib/http'
import { RateLimiter } from '@/lib/rate-limit'
import { SID_PATTERN } from '@/lib/viewing'
import { recordBeat } from '@/lib/viewing-store'

export const dynamic = 'force-dynamic'

// Generous: many viewers on one mobile network share an address. A player beats about 1.3 times a minute.
const perIp = new RateLimiter(600, 60_000)

/**
 * "Still watching" beat from the channel player (FR-14.12). Body: { sid, key }. The sid is a random id the
 * player made for its tab; it is only used in memory to count a viewer once per minute and is never stored.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  if (!perIp.hit(hashIp(await clientIp()))) return jsonError('Too many requests', 429)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonError('Bad request', 400)
  }
  const { sid, key } = (body ?? {}) as { sid?: unknown; key?: unknown }
  if (typeof sid !== 'string' || !SID_PATTERN.test(sid) || typeof key !== 'string' || key.length > 80) {
    return jsonError('Bad request', 400)
  }

  try {
    // Makes sure the item on air right now is known, even if nobody has asked /api/channel/now on this process yet.
    await getPublicNow()
  } catch {
    return jsonError('The channel is temporarily unavailable.', 503)
  }
  if (!recordBeat(sid, key)) return jsonError('Not on air', 409)
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}
