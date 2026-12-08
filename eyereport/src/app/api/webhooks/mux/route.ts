import { verifyWebhook, type MuxAsset } from '@/lib/mux'
import { applyAsset } from '@/lib/videos'

export const dynamic = 'force-dynamic'

/**
 * Mux tells us when a video is ready or failed (D42). Optional: without MUX_WEBHOOK_SECRET the app asks Mux itself
 * when a page shows a video still processing. Every request must carry a valid, recent Mux signature.
 */
export async function POST(request: Request) {
  const secret = process.env.MUX_WEBHOOK_SECRET?.trim()
  if (!secret) return new Response('Not configured', { status: 404 })
  const raw = await request.text()
  if (raw.length > 200_000 || !verifyWebhook(raw, request.headers.get('mux-signature'), secret)) return new Response('Bad signature', { status: 401 })
  let event: { type?: string; data?: MuxAsset }
  try {
    event = JSON.parse(raw)
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  if ((event.type === 'video.asset.ready' || event.type === 'video.asset.errored') && event.data?.id) {
    await applyAsset({ ...event.data, status: event.type === 'video.asset.ready' ? 'ready' : 'errored' })
  }
  // Anything else (uploads, other assets, Eye TV's events if the environment is shared) is acknowledged and ignored.
  return new Response(null, { status: 204 })
}
