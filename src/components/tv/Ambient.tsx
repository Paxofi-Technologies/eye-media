/* eslint-disable @next/next/no-img-element -- posters are served by the video provider's image CDN */
import { muxThumbnailUrl, type PlaybackSource } from '@/lib/playback'

/** Soft light behind the main player, taken from the picture itself. Decoration only. */
export function Ambient({ source }: { source: PlaybackSource | null }) {
  return (
    <div className="ambient" aria-hidden="true">
      {source?.kind === 'mux' && !source.token && <img src={muxThumbnailUrl(source.playbackId, { width: 320 })} alt="" referrerPolicy="no-referrer" />}
    </div>
  )
}
