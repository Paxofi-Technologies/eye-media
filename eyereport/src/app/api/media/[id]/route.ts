import { and, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { readStored } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * A report photo, for the citizen who took it. (Staff access comes with the moderation screens; public access only
 * once a report is published.) Anyone else gets 404, so ids reveal nothing.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  if (!UUID.test(id)) return notFound()
  const me = await getCurrentCitizen()
  if (!me) return notFound()
  const [row] = await db
    .select({ key: schema.reportMedia.storageKey, type: schema.reportMedia.mimeType })
    .from(schema.reportMedia)
    .where(and(eq(schema.reportMedia.id, id), eq(schema.reportMedia.citizenId, me.id), eq(schema.reportMedia.kind, 'photo')))
    .limit(1)
  if (!row?.key) return notFound()
  try {
    const bytes = await readStored(row.key)
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': row.type,
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  } catch {
    return notFound()
  }
}
