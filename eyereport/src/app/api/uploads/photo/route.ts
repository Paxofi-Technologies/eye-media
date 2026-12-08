import { randomUUID } from 'node:crypto'
import { and, count, eq, isNull } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { jsonError, sameOrigin } from '@/lib/http'
import { stripJpegMetadata } from '@/lib/jpeg'
import { RateLimiter } from '@/lib/rate-limit'
import { MAX_PHOTO_BYTES } from '@/lib/report-validation'
import { photoStorageReady, putFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const perCitizen = new RateLimiter(60, 60 * 60_000)
// Photos uploaded but not yet sent with a report; enough for a few drafts, not for filling the disk.
const MAX_PENDING = 20

/** Upload one photo (JPEG, already resized on the phone) for a report or project update the citizen is writing. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError('Forbidden', 403)
  const me = await getCurrentCitizen()
  if (!me) return jsonError('Please sign in again.', 401)
  if (!photoStorageReady()) return jsonError('Photo upload is not available yet.', 503)
  if (!perCitizen.hit(me.id)) return jsonError('Too many photos in a short time. Please wait a while.', 429)
  if (request.headers.get('content-type') !== 'image/jpeg') return jsonError('Only photos can be uploaded here.', 415)
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_PHOTO_BYTES) return jsonError('This photo is too large.', 413)

  const body = new Uint8Array(await request.arrayBuffer())
  if (body.length > MAX_PHOTO_BYTES) return jsonError('This photo is too large.', 413)
  const clean = stripJpegMetadata(body)
  if (!clean) return jsonError('This file is not a photo we can use. Try another one.', 415)

  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(schema.reportMedia)
    .where(and(eq(schema.reportMedia.citizenId, me.id), isNull(schema.reportMedia.reportId), isNull(schema.reportMedia.projectUpdateId)))
  if (n >= MAX_PENDING) return jsonError('You have too many photos waiting. Send your report or remove some photos first.', 409)

  const id = randomUUID()
  const at = new Date()
  const key = `photos/${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, '0')}/${id}.jpg`
  try {
    await putFile(key, clean)
  } catch (e) {
    console.error('[photo] could not store a photo:', e instanceof Error ? e.message : e)
    return jsonError('The photo could not be saved just now. Please try again.', 503)
  }
  await db.insert(schema.reportMedia).values({ id, citizenId: me.id, kind: 'photo', storageKey: key, mimeType: 'image/jpeg', byteSize: clean.length })
  return Response.json({ id }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
}
