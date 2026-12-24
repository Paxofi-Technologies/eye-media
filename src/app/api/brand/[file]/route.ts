import { builtInLogo, getBrandFile } from '@/lib/brand'
import { getChannel } from '@/lib/channel'
import { jsonError } from '@/lib/http'

export const dynamic = 'force-dynamic'

const png = (data: Buffer, cache: string) =>
  new Response(new Uint8Array(data), { headers: { 'Content-Type': 'image/png', 'Cache-Control': cache, 'Content-Security-Policy': "default-src 'none'" } })

/** The uploaded logo or symbol, and stamp.png: the current logo for Mux to stamp into live video (D26). */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  try {
    if (file === 'stamp.png') {
      const custom = await getBrandFile('logo')
      return png(custom ? custom.data : await builtInLogo((await getChannel()).logoLook), 'no-store')
    }
    const m = /^(logo|symbol)-([0-9a-f]{16})\.png$/.exec(file)
    const row = m ? await getBrandFile(m[1] as 'logo' | 'symbol') : null
    if (!m || !row) return jsonError('Not found.', 404)
    // The address changes with the picture, so it can be kept for good. An older address gets the current picture.
    return png(row.data, row.hash === m[2] ? 'public, max-age=31536000, immutable' : 'no-store')
  } catch (err) {
    console.error('[brand] failed', err instanceof Error ? err.message : err)
    return jsonError('The logo is temporarily unavailable.', 503)
  }
}
