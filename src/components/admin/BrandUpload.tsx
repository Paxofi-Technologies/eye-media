'use client'

import { startTransition, useActionState, useRef, useState } from 'react'
import { saveBrand, type OnAirResult } from '@/app/admin/on-air-actions'
import { BrandProvider, EyeGlyph, Logo } from '@/components/Logo'
import type { Brand } from '@/lib/on-air'
import { prepareLogo, type PreparedLogo } from './logo-image'

const SLOTS = {
  logo: { title: 'Main logo', hint: 'Shown on the picture, at the top of the website and in this staff area. Use a version made for dark backgrounds, with no background of its own.', min: 200 },
  symbol: { title: 'Small symbol', hint: 'Shown in the red block of the lower thirds and where a video has no picture. A white, square version of the logo works best.', min: 64 },
}

function Slot({ kind, brand }: { kind: keyof Brand; brand: Brand }) {
  const [state, action, pending] = useActionState<OnAirResult, FormData>(saveBrand, { ok: false, message: null })
  const [chosen, setChosen] = useState<PreparedLogo | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [seen, setSeen] = useState(state)
  const input = useRef<HTMLInputElement>(null)
  const { title, hint, min } = SLOTS[kind]
  if (state !== seen) {
    setSeen(state)
    if (state.ok) setChosen(null)
  }

  const send = (intent: 'save' | 'remove') => {
    const data = new FormData()
    data.set('kind', kind)
    data.set('intent', intent)
    if (intent === 'save' && chosen) data.set('image', chosen.file)
    startTransition(() => action(data))
  }
  const choose = async (file: File | undefined) => {
    if (!file) return
    setProblem(null)
    setChosen(null)
    try {
      setChosen(await prepareLogo(file))
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'This file could not be read as an image.')
    }
    // Lets the same file be chosen again.
    if (input.current) input.current.value = ''
  }

  return (
    <div className="brand-slot" data-testid={`brand-${kind}`}>
      <h3>{title}</h3>
      <p className="field-hint">{hint}</p>
      <BrandProvider value={chosen ? { ...brand, [kind]: chosen } : brand}>
        <div className="brand-sample" data-kind={kind}>
          {kind === 'logo' ? <Logo href="/tv" sub="TV" /> : <EyeGlyph />}
        </div>
      </BrandProvider>
      <div className="field">
        <label className="label" htmlFor={`brand-${kind}`}>
          {chosen ? 'Preview above. Choose another file' : 'Choose a file (PNG or SVG is best)'}
        </label>
        <input id={`brand-${kind}`} ref={input} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg,.svg" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
      <div role="status">
        {chosen?.solid && <p className="alert alert-error">This image has a solid background, so it will show as a box. A transparent PNG or SVG looks better.</p>}
        {chosen && chosen.width < min && <p className="alert alert-error">This image is small ({chosen.width} pixels wide) and may look blurred on a large screen.</p>}
        {problem && <p className="alert alert-error">{problem}</p>}
        {!chosen && !problem && state.message && <p className={`alert ${state.ok ? 'alert-success' : 'alert-error'}`}>{state.message}</p>}
        {chosen && !state.ok && state.message && <p className="alert alert-error">{state.message}</p>}
      </div>
      <div className="action-row">
        {chosen && (
          <>
            <button className="btn btn-primary" type="button" disabled={pending} onClick={() => send('save')}>
              {pending ? 'Saving…' : `Use this ${kind}`}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setChosen(null)}>
              Cancel
            </button>
          </>
        )}
        {!chosen && brand[kind] && (
          <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => send('remove')}>
            Back to the built-in {kind}
          </button>
        )}
      </div>
    </div>
  )
}

/** Replace the Eye TV logo without a new release (D26). */
export function BrandUpload({ brand }: { brand: Brand }) {
  return (
    <section className="form-panel" aria-labelledby="brand-h">
      <h2 id="brand-h">Change the logo</h2>
      <p className="field-hint">
        A new logo applies everywhere at once, including live events that start after the change. Recordings that already have the old logo stamped in keep it.
      </p>
      <Slot kind="logo" brand={brand} />
      <Slot kind="symbol" brand={brand} />
    </section>
  )
}
