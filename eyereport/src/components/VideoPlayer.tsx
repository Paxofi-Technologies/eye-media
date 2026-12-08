'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Playable } from '@/lib/videos'

const MuxPlayer = dynamic(() => import('@mux/mux-player-react'), { ssr: false, loading: () => <div className="video-box" /> })

const NOT_READY: Record<string, string> = {
  uploading: 'The video is still uploading.',
  processing: 'The video is being prepared. It usually takes a minute or two; it will appear here by itself.',
  errored: 'This video could not be used.',
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A private Mux video played with short-lived signed tokens; the player loads only when someone taps play. */
export function VideoPlayer({ video, title }: { video: Playable; title: string }) {
  const [playing, setPlaying] = useState(false)
  const router = useRouter()
  const waiting = video.state === 'processing' || video.state === 'uploading'
  // While Mux prepares the video, look again every 15 seconds (the server asks Mux at most every 20).
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => router.refresh(), 15_000)
    return () => clearInterval(t)
  }, [waiting, router])
  if (video.state !== 'ready') {
    return (
      <div className="video-box video-wait" data-testid="video-not-ready">
        <p>{video.state === 'errored' && video.error ? `${NOT_READY.errored} ${video.error}` : NOT_READY[video.state]}</p>
      </div>
    )
  }
  const poster = `https://image.mux.com/${video.playbackId}/thumbnail.webp?token=${video.thumbToken}`
  return (
    <div className="video-box" data-testid="video-player">
      {playing ? (
        <MuxPlayer
          playbackId={video.playbackId}
          tokens={{ playback: video.token, thumbnail: video.thumbToken }}
          streamType="on-demand"
          autoPlay
          title={title}
          accentColor="#E10600"
          disableTracking
          disableCookies
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <button type="button" className="video-poster" onClick={() => setPlaying(true)} aria-label={`Play video: ${title}`}>
          <img src={poster} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          <span className="video-play" aria-hidden="true">
            ▶
          </span>
          {video.durationSeconds ? <span className="video-length">{mmss(video.durationSeconds)}</span> : null}
        </button>
      )}
    </div>
  )
}
