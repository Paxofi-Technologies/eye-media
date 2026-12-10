'use client'

import { useEffect, useRef } from 'react'
import type { TurnstileAction, TurnstileClient } from '@/lib/turnstile'

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null
function loadTurnstile(src: string): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not load')))
    s.onerror = () => {
      loading = null
      reject(new Error('Turnstile did not load'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/**
 * Cloudflare's check that a person, not a program, is sending the form (D45). It adds the hidden
 * `cf-turnstile-response` field the server checks. Most people never have to click anything. Each answer works once,
 * so it starts again whenever `attempt` changes (the form came back with an error).
 */
export function Turnstile({ config, action, attempt }: { config: TurnstileClient; action: TurnstileAction; attempt: unknown }) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const first = useRef(true)

  useEffect(() => {
    if (!config || !box.current) return
    let gone = false
    loadTurnstile(config.scriptUrl).then(
      (t) => {
        if (gone || !box.current || widget.current) return
        widget.current = t.render(box.current, { sitekey: config.siteKey, action, theme: 'auto', size: 'flexible', appearance: 'interaction-only' })
      },
      () => undefined, // Blocked or offline: the server then explains that the check is missing.
    )
    return () => {
      gone = true
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [config, action])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (widget.current) window.turnstile?.reset(widget.current)
  }, [attempt])

  if (!config) return null
  return <div ref={box} className="turnstile-box" data-testid="turnstile" />
}
