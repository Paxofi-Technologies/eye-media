'use client'

import { useEffect, useRef, useState } from 'react'
import { MIN_POLL_MS, type OnAirState } from '@/lib/on-air'
import { LogoBug, LowerThird, type Lower } from './OnAirGraphics'

export type OnAirTarget = { channel?: boolean; eventId?: string | null }
type NowNext = { key: string; title: string; next: string | null }
type Shown = { graphic: Lower & { id: string }; on: boolean }

/** "Now playing" comes in shortly after a programme starts, then leaves. */
const NOW_NEXT_IN = 2_500
const NOW_NEXT_OUT = 14_500

/** Asks what is on air while something is playing and the page is visible. Keeps the last answer if a request fails. */
function useOnAir(url: string | null) {
  const [state, setState] = useState<OnAirState | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)

  useEffect(() => {
    if (!url) return
    let stopped = false
    let poll = 0
    let hide = 0
    const leave = () => setShown((s) => (s?.on ? { ...s, on: false } : s))
    const ask = async () => {
      window.clearTimeout(poll)
      let wait = MIN_POLL_MS
      if (document.visibilityState === 'visible') {
        try {
          const res = await fetch(url)
          if (!res.ok) throw new Error(String(res.status))
          const body = (await res.json()) as OnAirState
          if (stopped) return
          wait = body.pollMs
          setState(body)
          window.clearTimeout(hide)
          const g = body.graphic
          if (g) {
            setShown({ graphic: { id: g.id, kicker: g.kicker, line1: g.line1, line2: g.line2, news: g.kind === 'news' }, on: true })
            // Leaves on time by itself, measured from the server's clock.
            if (g.hideAt !== null) hide = window.setTimeout(leave, Math.max(0, g.hideAt - body.serverTime))
          } else leave()
        } catch {
          wait = MIN_POLL_MS * 2
        }
      }
      if (!stopped) poll = window.setTimeout(ask, wait * (0.9 + Math.random() * 0.2))
    }
    const onVisible = () => document.visibilityState === 'visible' && void ask()
    void ask()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearTimeout(poll)
      window.clearTimeout(hide)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [url])

  return { state, shown }
}

type Controller = HTMLElement & { fullscreenElement: Element }
type FullscreenDocument = Document & { webkitFullscreenEnabled?: boolean }

/**
 * The box around a player that carries the on-air graphics. Full screen is pointed at this box instead of the bare
 * player, so the graphics come along. iPhones can only put the video itself full screen (which hides anything drawn
 * over it), so there a "Fill screen" button enlarges this box within the page instead.
 */
export function OnAirStage({
  target,
  eventId,
  active,
  live = false,
  nowNext = null,
  className = '',
  children,
}: {
  target: OnAirTarget | null
  /** The live event the channel is carrying right now. */
  eventId?: string | null
  active: boolean
  live?: boolean
  nowNext?: NowNext | null
  className?: string
  children: React.ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [controls, setControls] = useState(false)
  const [canFill, setCanFill] = useState(false)
  const [filled, setFilled] = useState(false)
  const [autoKey, setAutoKey] = useState<string | null>(null)
  const [lastAuto, setLastAuto] = useState<NowNext | null>(null)

  const event = eventId ?? target?.eventId ?? null
  const query = [target?.channel ? 'channel=1' : '', event ? `event=${event}` : ''].filter(Boolean).join('&')
  const { state, shown } = useOnAir(target && active ? `/api/on-air?${query}` : null)

  // The player is loaded on demand, so look for it until it is there.
  useEffect(() => {
    if (!active || !target) return
    let controller: Controller | null = null
    // The player's buttons are visible while the viewer is active or the picture is paused.
    const watch = new MutationObserver(() => onControls())
    const onControls = () => setControls(Boolean(controller) && (!controller!.hasAttribute('userinactive') || controller!.hasAttribute('mediapaused')))
    const id = window.setInterval(() => {
      const el = box.current?.querySelector('mux-player') as (HTMLElement & { mediaController?: Controller | null }) | null
      const found = el?.mediaController
      if (!found || !box.current || found === controller) return
      watch.disconnect()
      controller = found
      controller.fullscreenElement = box.current
      watch.observe(controller, { attributes: true, attributeFilter: ['userinactive', 'mediapaused'] })
      const doc = document as FullscreenDocument
      setCanFill(!doc.fullscreenEnabled && !doc.webkitFullscreenEnabled)
      onControls()
    }, 300)
    return () => {
      window.clearInterval(id)
      watch.disconnect()
    }
  }, [active, target])

  const key = nowNext?.key ?? null
  const auto = Boolean(state?.autoNowNext) && active
  const title = nowNext?.title
  const next = nowNext?.next ?? null
  useEffect(() => {
    if (!auto || !key || !title) return
    const a = window.setTimeout(() => {
      setLastAuto({ key, title, next })
      setAutoKey(key)
    }, NOW_NEXT_IN)
    const b = window.setTimeout(() => setAutoKey(null), NOW_NEXT_OUT)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
      setAutoKey(null)
    }
  }, [auto, key, title, next])

  useEffect(() => {
    if (!filled) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFilled(false)
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = before
      window.removeEventListener('keydown', esc)
    }
  }, [filled])

  // Staff graphics always win over the automatic one.
  const staffOn = Boolean(shown?.on)
  const autoOn = !staffOn && autoKey !== null && autoKey === key
  const newsLine = staffOn && Boolean(shown?.graphic.news && shown.graphic.line2)
  const narrow = state?.logo?.corner === 'br'

  return (
    <div ref={box} className={`player${className ? ` ${className}` : ''}${filled && active ? ' oa-filled' : ''}`}>
      {children}
      {target && active && (
        <div className="oa-frame" data-controls={controls || undefined}>
          {shown && <LowerThird key={shown.graphic.id} graphic={shown.graphic} on={shown.on} narrow={narrow} />}
          {lastAuto && !staffOn && (
            <LowerThird
              key={`auto:${lastAuto.key}`}
              graphic={{ kicker: live ? 'Live now' : 'Now playing', line1: lastAuto.title, line2: lastAuto.next ? `Up next: ${lastAuto.next}` : null, news: false }}
              on={autoOn}
              narrow={narrow}
            />
          )}
          {state?.logo && <LogoBug logo={state.logo} live={live} raised={newsLine} />}
        </div>
      )}
      {target && active && canFill && (
        <button type="button" className="oa-fill" data-right={state?.logo?.corner === 'tl' || undefined} onClick={() => setFilled(!filled)}>
          {filled ? 'Close' : 'Fill screen'}
        </button>
      )}
    </div>
  )
}
