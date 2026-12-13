import { applyEyeTvEvent } from '@/lib/eyetv-handoff'
import { eyeTvConfig, eyeTvEventSchema, verifySignature } from '@/lib/eyetv'

export const dynamic = 'force-dynamic'

/**
 * Eye TV → EyeReport: what the Eye TV editor decided about a video we handed over (D47). Give Eye TV this address as
 * EYE_REPORT_CALLBACK_URL. Signed with the shared secret (`X-EyeTV-Signature: t=…,v1=…`). Eye TV retries until it
 * gets a 2xx, so anything we cannot use is still acknowledged once the signature is right.
 */
export async function POST(request: Request) {
  const { secret, secretOk } = eyeTvConfig()
  if (!secretOk) return new Response('Not configured', { status: 404 })
  const raw = await request.text()
  if (raw.length > 20_000 || !verifySignature(raw, request.headers.get('x-eyetv-signature'), secret)) return new Response('Bad signature', { status: 401 })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  const parsed = eyeTvEventSchema.safeParse(body)
  if (!parsed.success) return new Response('Bad request', { status: 400 })
  await applyEyeTvEvent(parsed.data)
  return new Response(null, { status: 204 })
}
