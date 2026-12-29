'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type MuxPlayerElement from '@mux/mux-player'
import type { MuxPlayerCSSProperties } from '@mux/mux-player-react'
import { clockSkewMs, positionSeconds, type PublicNow } from '@/lib/channel-payload'
import { formatClock } from '@/lib/format'
import { BEAT_INTERVAL_MS } from '@/lib/viewing'
import { OnAirStage } from './OnAirStage'
import { ChannelIdent } from './ChannelIdent'
import { PlayIcon } from './PlayIcon'

const MuxPlayer = dynamic(() => import('@mux/mux-player-react'), {
  ssr: false,
  loading: () => <div className="player-loading">Loading player…</div>,
})

/** Drift allowed before a viewer is pulled back to the channel position (FR-14.6: "within a few seconds"). */
const DRIFT_SECONDS = 4
const DATA_SAVER_KEY = 'eyetv-data-saver'
const DATA_SAVER_EVENT = 'eyetv-data-saver'

/** The data-saver choice lives in localStorage so it survives visits; read it without a hydration mismatch. */
function useDataSaver(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      window.addEventListener('storage', cb)
      window.addEventListener(DATA_SAVER_EVENT, cb)
      return () => {
        window.removeEventListener('storage', cb)
        window.removeEventListener(DATA_SAVER_EVENT, cb)
      }
    },
    () => window.localStorage.getItem(DATA_SAVER_KEY) === '1',
    () => false,
  )
  const set = (v: boolean) => {
    window.localStorage.setItem(DATA_SAVER_KEY, v ? '1' : '0')
    window.dispatchEvent(new Event(DATA_SAVER_EVENT))
  }
  return [value, set]
}

/** Hides scrubbing and skip controls: the channel is shared, so nobody seeks. */
const NO_SEEK_STYLE = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  '--time-range': 'none',
  '--seek-backward-button': 'none',
  '--seek-forward-button': 'none',
  '--playback-rate-button': 'none',
  '--duration-display': 'none',
} as MuxPlayerCSSProperties

const CHANNEL_TARGET = { channel: true } as const
const SID_KEY = 'eyetv-sid'

/** A random id for this browser tab, used only to count the viewer once per minute (never stored on the server). */
function tabId(): string {
  try {
    let id = window.sessionStorage.getItem(SID_KEY)
    if (!id) {
      id = crypto.randomUUID()
      window.sessionStorage.setItem(SID_KEY, id)
    }
    return id
  } catch {
    // Storage blocked: an id per page load still counts the viewer once per minute.
    return ((window as unknown as { __eyeSid?: string }).__eyeSid ??= crypto.randomUUID())
  }
}

/** While something is playing and the tab is visible, tell the server once in a while (FR-14.12 audience counts). */
function useViewingBeat(key: string | null) {
  useEffect(() => {
    if (!key) return
    const send = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/channel/beat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sid: tabId(), key }),
        keepalive: true,
      }).catch(() => {})
    }
    send()
    const id = window.setInterval(send, BEAT_INTERVAL_MS)
    const onVisible = () => document.visibilityState === 'visible' && send()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key])
}

const fmtCountdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The Eye TV channel player (FR-14.6, FR-14.7, FR-14.8). The server says what is on and since when;
 * this component keeps every viewer at that position, advances by itself, and asks again when the
 * answer expires.
 */
export function ChannelPlayer({ initial }: { initial: PublicNow | null }) {
  const [data, setData] = useState<PublicNow | null>(initial)
  const [skew, setSkew] = useState(0)
  const [started, setStarted] = useState(false)
  const [paused, setPaused] = useState(false)
  // Remembered per item, so a new programme starts without the previous one's error.
  const [failure, setFailure] = useState<{
    key: string
    message: string
  } | null>(null)
  const [offline, setOffline] = useState(false)
  // The item actually playing (set by the player's "playing" event), for audience counts.
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const [dataSaver, setDataSaver] = useDataSaver()
  // Start from the server timestamp so the first client render matches the server HTML (no hydration mismatch).
  const [tick, setTick] = useState(() => initial?.serverTime ?? 0)
  const el = useRef<MuxPlayerElement | null>(null)
  const syncing = useRef(false)

  const now = tick + skew

  const refresh = useCallback(async () => {
    const t0 = Date.now()
    try {
      const res = await fetch('/api/channel/now', { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      const body = (await res.json()) as PublicNow
      const t1 = Date.now()
      setSkew(clockSkewMs(body.serverTime, t1, t1 - t0))
      setOffline(false)
      setData((prev) => (prev && prev.key === body.key && prev.validUntil === body.validUntil && prev.state === body.state ? prev : body))
    } catch {
      setOffline(true)
    }
  }, [])

  // Ask again when the current answer expires (with jitter so a large audience does not arrive in the same second).
  useEffect(() => {
    const wait = data ? Math.max(1_000, data.validUntil - (Date.now() + skew)) + Math.random() * 1_500 : 0
    const id = window.setTimeout(refresh, offline ? 5_000 : Math.min(wait, 60_000))
    return () => window.clearTimeout(id)
  }, [data, skew, offline, refresh])

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1_000)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const failed = failure && failure.key === data?.key ? failure.message : null

  const expected = () => positionSeconds(data?.startedAt ?? null, Date.now() + skew)

  /** Put the viewer back where the channel is: the shared position for programmes, the live edge for live events. */
  const toLive = useCallback(() => {
    const p = el.current
    if (!p || !data) return
    syncing.current = true
    if (data.playback?.kind === 'mux' && data.playback.live) {
      const r = p.seekable
      if (r && r.length) p.currentTime = r.end(r.length - 1)
    } else if (Math.abs(p.currentTime - expected()) > DRIFT_SECONDS) {
      p.currentTime = expected()
    }
    window.setTimeout(() => (syncing.current = false), 300)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, skew])

  // Check drift every few seconds (buffering on slow networks makes a viewer fall behind).
  useEffect(() => {
    if (!started) return
    const id = window.setInterval(() => {
      if (el.current && !el.current.paused) toLive()
    }, 5_000)
    return () => window.clearInterval(id)
  }, [started, toLive])

  const toggleDataSaver = () => setDataSaver(!dataSaver)

  const playable = data?.playback?.kind === 'mux' ? data.playback : null
  useViewingBeat(started && playable && playingKey === data?.key ? playingKey : null)
  const progress =
    data?.startedAt != null && data.endsAt != null && data.endsAt > data.startedAt
      ? Math.min(1, Math.max(0, (now - data.startedAt) / (data.endsAt - data.startedAt)))
      : null

  let screen: React.ReactNode
  if (!data) {
    screen = <Card title="Tuning in…" />
  } else if (data.state === 'off_air') {
    const at = data.offAir?.nextOnAirAt
    screen = (
      <Card kicker="Off air" title={data.offAir?.message || 'Eye TV is off air right now.'}>
        {at && (
          <p>
            Back on air at <strong>{formatClock(new Date(at))}</strong> (Lagos time), in {fmtCountdown(at - now)}.
          </p>
        )}
      </Card>
    )
  } else if (data.state === 'starting_soon') {
    screen = (
      <Card kicker="Starting soon" title={data.title ?? 'Live coverage'}>
        {data.startingSoonAt && (
          <p>
            {now < data.startingSoonAt
              ? `Starts in ${fmtCountdown(data.startingSoonAt - now)}`
              : 'We are waiting for the broadcast to begin. Stay with us.'}
          </p>
        )}
      </Card>
    )
  } else if (!playable && data.state === 'live' && data.liveEventId) {
    // The broadcast is on but has no stream the channel player can use yet: send viewers to its page.
    screen = (
      <Card kicker="Live now" title={data.title ?? 'Live coverage'}>
        <p>
          <a className="btn btn-primary" href={`/tv/live/${data.liveEventId}`}>
            Watch the live broadcast →
          </a>
        </p>
      </Card>
    )
  } else if (!playable) {
    screen = <Card kicker="Eye TV" title="We will be right back." />
  } else if (!started) {
    screen = (
      <button
        type="button"
        className="poster channel-poster"
        onClick={() => setStarted(true)}
        aria-label={`Watch Eye TV: ${data.title ?? 'now playing'}`}
      >
        <ChannelIdent />
        <div className="channel-poster-copy">
          <span className={data.state === 'live' ? 'badge badge-live' : 'badge badge-cat'}>
            {data.state === 'live' && <span className="pulse" />}
            {data.state === 'live' ? 'LIVE NOW' : 'ON NOW'}
          </span>
          <strong>{data.title ?? 'Eye TV'}</strong>
          {data.episode && <span>{data.episode}</span>}
        </div>
        <div className="play">
          <PlayIcon size={64} />
        </div>
      </button>
    )
  } else {
    screen = (
      <>
        <MuxPlayer
          key={data.key}
          ref={(node) => {
            el.current = (node as unknown as MuxPlayerElement) ?? null
          }}
          playbackId={playable.playbackId}
          tokens={playable.token ? { playback: playable.token } : undefined}
          streamType={playable.live ? 'live' : 'on-demand'}
          startTime={playable.live ? undefined : expected()}
          autoPlay="any"
          nohotkeys
          // Adaptive streaming follows the connection anyway (FR-14.11). Data saver also caps quality: no more than
          // 720p, and never above what the screen shows (a phone gets a small rendition).
          maxResolution={dataSaver ? '720p' : undefined}
          capRenditionToPlayerSize={dataSaver ? true : undefined}
          title={data.title ?? 'Eye TV'}
          metadata={{
            video_title: [data.title ?? 'Eye TV', data.episode].filter(Boolean).join(': '),
            player_name: 'eye-tv-channel',
          }}
          accentColor="#E10600"
          primaryColor="#FFFFFF"
          secondaryColor="#0B0B0B"
          disableTracking
          style={NO_SEEK_STYLE}
          onPlaying={() => setPlayingKey(data.key)}
          onPause={() => {
            setPaused(true)
            setPlayingKey(null)
          }}
          onPlay={() => {
            setPaused(false)
            toLive()
          }}
          onSeeking={() => {
            if (!syncing.current && !playable.live) toLive()
          }}
          onEnded={() => {
            setPlayingKey(null)
            refresh()
          }}
          onError={() => {
            setPlayingKey(null)
            setFailure({
              key: data.key,
              message: 'This programme cannot play right now. Trying again…',
            })
            window.setTimeout(refresh, 5_000)
          }}
        />
        {failed && (
          <div className="channel-error" role="status">
            {failed}
          </div>
        )}
      </>
    )
  }

  return (
    <div className="channel">
      <OnAirStage
        className="channel-player"
        target={CHANNEL_TARGET}
        eventId={data?.state === 'live' ? data.liveEventId : null}
        active={started && Boolean(playable)}
        live={data?.state === 'live'}
        nowNext={
          playingKey && playingKey === data?.key && data.title
            ? { key: data.key, title: data.title, next: data.next ? `${data.next.title}, ${formatClock(new Date(data.next.startsAt))}` : null }
            : null
        }
      >
        {screen}
      </OnAirStage>

      <div className="channel-bar">
        {data && (data.state === 'live' || ((data.state === 'program' || data.state === 'fallback') && playable)) ? (
          <div className="channel-now">
            <div className="channel-kicker">
              {data.state === 'live' ? (
                <span className="badge badge-live">
                  <span className="pulse" />
                  LIVE
                </span>
              ) : (
                <span>Now playing</span>
              )}
              {offline && <span className="channel-offline">Reconnecting…</span>}
            </div>
            <h2>{data.title ?? 'Eye TV'}</h2>
            {data.episode && <p className="channel-episode">{data.episode}</p>}
            {progress != null && data.startedAt != null && data.endsAt != null && (
              <div className="channel-progress">
                <span>{formatClock(new Date(data.startedAt))}</span>
                <div
                  className="bar"
                  role="progressbar"
                  aria-label="Programme progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                >
                  <i style={{ width: `${progress * 100}%` }} />
                </div>
                <span>{formatClock(new Date(data.endsAt))}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="channel-now" />
        )}
        <div className="channel-actions">
          {started && paused && (
            <button type="button" className="btn btn-primary" onClick={() => el.current?.play()}>
              Back to live
            </button>
          )}
          <label className="channel-saver">
            <input type="checkbox" checked={dataSaver} onChange={toggleDataSaver} /> Data saver
          </label>
        </div>
      </div>

      {data?.next && (
        <div className="channel-next">
          <span className="channel-kicker">Up next</span>
          <strong>{data.next.title}</strong>
          <span>
            {formatClock(new Date(data.next.startsAt))}
            {data.next.kind === 'live_event' ? ' · Live' : ''}
          </span>
        </div>
      )}
    </div>
  )
}

function Card({ kicker, title, children }: { kicker?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="channel-card">
      <ChannelIdent />
      <div className="channel-card-copy">
        {kicker && <span className="channel-kicker">{kicker}</span>}
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}
