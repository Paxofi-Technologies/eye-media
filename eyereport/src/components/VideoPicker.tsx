'use client'

import { useEffect, useRef, useState } from 'react'

type State =
  | { step: 'idle' }
  | { step: 'uploading'; name: string; percent: number }
  | { step: 'finishing'; name: string }
  | { step: 'done'; name: string; id: string }
  | { step: 'failed'; message: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * One short video for a report or project update (D42). The file goes straight from the phone to Mux in 5 MB
 * pieces, so a dropped connection only resends the current piece. The form gets the id as a hidden `video` field.
 */
export function VideoPicker({ enabled, maxBytes, maxMinutes, onBusy }: { enabled: boolean; maxBytes: number; maxMinutes: number; onBusy: (busy: boolean) => void }) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const upload = useRef<{ abort: () => void } | null>(null)
  const idRef = useRef<string | null>(null)
  const busy = state.step === 'uploading' || state.step === 'finishing'
  useEffect(() => onBusy(busy), [busy, onBusy])

  async function start(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('video/')) return setState({ step: 'failed', message: 'That file is not a video.' })
    if (file.size > maxBytes) return setState({ step: 'failed', message: `This video is larger than ${Math.round(maxBytes / 1024 / 1024)} MB. Record a shorter clip (up to ${maxMinutes} minutes).` })
    setState({ step: 'uploading', name: file.name, percent: 0 })
    try {
      const res = await fetch('/api/uploads/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ size: file.size }) })
      const body = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: string }
      if (!res.ok || !body.id || !body.url) throw new Error(body.error ?? 'Video upload could not start. Try again.')
      idRef.current = body.id
      const { createUpload } = await import('@mux/upchunk')
      await new Promise<void>((resolve, reject) => {
        const up = createUpload({ endpoint: body.url!, file, chunkSize: 5120, attempts: 10, delayBeforeAttempt: 3 })
        upload.current = up
        up.on('progress', (e) => setState({ step: 'uploading', name: file.name, percent: Math.floor(e.detail as number) }))
        up.on('success', () => resolve())
        up.on('error', (e) => reject(new Error((e.detail as { message?: string })?.message ?? 'The upload stopped.')))
      })
      setState({ step: 'finishing', name: file.name })
      for (let i = 0; i < 60; i++) {
        const done = await fetch(`/api/uploads/video/${body.id}/complete`, { method: 'POST' })
        const d = (await done.json().catch(() => ({}))) as { ready?: boolean; error?: string }
        if (!done.ok) throw new Error(d.error ?? 'The video could not be used.')
        if (d.ready) return setState({ step: 'done', name: file.name, id: body.id })
        await sleep(2000)
      }
      throw new Error('The video service is slow to answer. Try again in a moment.')
    } catch (e) {
      setState({ step: 'failed', message: e instanceof Error ? e.message : 'Upload failed.' })
    }
  }

  async function remove() {
    upload.current?.abort()
    upload.current = null
    const id = idRef.current
    idRef.current = null
    setState({ step: 'idle' })
    if (id) await fetch(`/api/uploads/video/${id}`, { method: 'DELETE' }).catch(() => undefined)
  }

  if (!enabled) return <p className="field-hint">Video upload is not available yet.</p>
  return (
    <div data-testid="video-picker">
      <p className="field-hint" style={{ marginTop: 0 }}>
        One video, up to {maxMinutes} minutes ({Math.round(maxBytes / 1024 / 1024)} MB). On mobile data it can take a while: keep this page open until it says
        &ldquo;Added&rdquo;. Videos keep any voices and faces in them, so only film what is safe to share.
      </p>
      {state.step === 'idle' || state.step === 'failed' ? (
        <>
          {state.step === 'failed' && (
            <p className="field-error" role="alert" data-testid="video-error">
              {state.message}
            </p>
          )}
          <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
            Add a video
            <input
              type="file"
              accept="video/*"
              className="visually-hidden"
              data-testid="video-input"
              onChange={(e) => {
                void start(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </>
      ) : (
        <div className="video-progress">
          <span className="photo-state" role="status" data-testid="video-state">
            {state.step === 'uploading' ? `Uploading ${state.name}: ${state.percent}%` : state.step === 'finishing' ? 'Almost done…' : `${state.name}: Added`}
          </span>
          {state.step === 'uploading' && <progress max={100} value={state.percent} />}
          <button type="button" className="link-button" onClick={remove}>
            Remove
          </button>
          {state.step === 'done' && <input type="hidden" name="video" value={state.id} />}
        </div>
      )}
    </div>
  )
}
