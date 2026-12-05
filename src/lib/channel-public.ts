import 'server-only'
import { eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getChannelNow } from './channel'
import { buildPublicNow, type PublicNow } from './channel-payload'
import { isMuxId } from './playback'
import { muxStatus } from './mux'
import { signPlaybackToken } from './mux-security'
import { noteOnAir } from './viewing-store'

/**
 * One shared answer for every viewer, rebuilt at most once per CACHE_MS. A large audience therefore costs the
 * database one set of queries every couple of seconds, not one per viewer (FR-14.14, NFR scalability).
 */
const CACHE_MS = 2_000
let cached: { builtAt: number; value: PublicNow } | null = null
let inflight: Promise<PublicNow> | null = null

async function build(at: Date): Promise<PublicNow> {
  const { now, videos, events } = await getChannelNow(at)

  // Only a live event that is on air exposes its public playback id.
  let livePublicId: string | null = null
  if (now.state === 'live') {
    const row = await db.query.liveEvents.findFirst({
      where: eq(schema.liveEvents.id, now.liveEventId),
      columns: { id: true, status: true, muxPublicPlaybackId: true },
    })
    if (row?.status === 'live' && isMuxId(row.muxPublicPlaybackId)) livePublicId = row.muxPublicPlaybackId
  }

  return buildPublicNow(now, {
    now: at,
    videos,
    events,
    signVideo: (privateId, ttl) => (muxStatus().signing && isMuxId(privateId) ? signPlaybackToken(privateId, 'v', ttl) : null),
    livePlaybackId: () => livePublicId,
  })
}

export async function getPublicNow(): Promise<PublicNow> {
  const t = Date.now()
  if (cached && t - cached.builtAt < CACHE_MS && t < cached.value.validUntil) return cached.value
  inflight ??= build(new Date(t))
    .then((value) => {
      cached = { builtAt: t, value }
      noteOnAir(value.key, { title: value.title, state: value.state }, value.validUntil)
      return value
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}
