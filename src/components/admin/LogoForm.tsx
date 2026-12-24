'use client'

import { startTransition, useActionState, useState } from 'react'
import { saveLogo, type OnAirResult } from '@/app/admin/on-air-actions'
import type { BrandImage } from '@/lib/on-air'
import { LogoBug } from '@/components/tv/OnAirGraphics'

type Settings = { logoOn: boolean; logoLook: 'colour' | 'white'; logoCorner: 'tl' | 'tr' | 'br'; logoSize: number; logoOpacity: number; autoNowNext: boolean; burnLogo: boolean }

/** The Eye TV logo on the picture, for the channel and every live event. */
export function LogoForm({ initial, canBurn, image }: { initial: Settings; canBurn: boolean; image: BrandImage | null }) {
  const [state, action, pending] = useActionState<OnAirResult, FormData>(saveLogo, { ok: false, message: null })
  const [v, setV] = useState(initial)
  const set = <K extends keyof Settings>(k: K, value: Settings[K]) => setV({ ...v, [k]: value })

  return (
    <form
      className="form-panel"
      aria-labelledby="logo-h"
      onSubmit={(e) => {
        // Sent by hand so the browser does not reset the fields after saving.
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => action(data))
      }}
    >
      <h2 id="logo-h">Logo on the picture</h2>
      <div className="oa-monitor">
        <div className="oa-frame">{v.logoOn && <LogoBug logo={{ look: v.logoLook, corner: v.logoCorner, size: v.logoSize, opacity: v.logoOpacity, image }} live={false} />}</div>
      </div>
      {state.message && (
        <div className={`alert ${state.ok ? 'alert-success' : 'alert-error'}`} role="status">
          {state.message}
        </div>
      )}
      <label className="check">
        <input type="checkbox" name="logoOn" checked={v.logoOn} onChange={(e) => set('logoOn', e.target.checked)} /> Show the logo on the picture
      </label>
      <div className="field" hidden={Boolean(image)}>
        <label className="label" htmlFor="logoLook">Look</label>
        <select id="logoLook" name="logoLook" value={v.logoLook} onChange={(e) => set('logoLook', e.target.value as Settings['logoLook'])}>
          <option value="colour">Full colour</option>
          <option value="white">White only</option>
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="logoCorner">Corner</label>
        <select id="logoCorner" name="logoCorner" value={v.logoCorner} onChange={(e) => set('logoCorner', e.target.value as Settings['logoCorner'])}>
          <option value="tr">Top right</option>
          <option value="tl">Top left</option>
          <option value="br">Bottom right</option>
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="logoSize">Size</label>
        <input id="logoSize" name="logoSize" type="range" min={10} max={24} value={v.logoSize} onChange={(e) => set('logoSize', Number(e.target.value))} />
      </div>
      <div className="field">
        <label className="label" htmlFor="logoOpacity">Strength ({v.logoOpacity}%)</label>
        <input id="logoOpacity" name="logoOpacity" type="range" min={35} max={100} step={5} value={v.logoOpacity} onChange={(e) => set('logoOpacity', Number(e.target.value))} />
      </div>
      <h3>Automatic on the channel</h3>
      <label className="check">
        <input type="checkbox" name="autoNowNext" checked={v.autoNowNext} onChange={(e) => set('autoNowNext', e.target.checked)} /> Show “Now playing” and “Up next” when a programme starts
      </label>
      <h3>Stamp the logo into live video</h3>
      <label className="check">
        <input type="checkbox" name="burnLogo" checked={v.burnLogo} disabled={!canBurn && !v.burnLogo} onChange={(e) => set('burnLogo', e.target.checked)} /> Stamp it into new live streams
      </label>
      <p className="field-hint">
        Mux puts the logo into the picture itself, so it also shows in iPhone full screen. It then stays in the recording for good. This applies only to live events created after you turn it on; events that already have a stream keep the logo drawn by the website.
        {!canBurn && ' It needs the site to be on https with Mux connected.'}
      </p>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save'}
      </button>
    </form>
  )
}
