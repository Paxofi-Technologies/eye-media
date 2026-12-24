'use client'

import { useActionState, useEffect, useState } from 'react'
import { controlGraphic, saveGraphic, type OnAirResult } from '@/app/admin/on-air-actions'
import { LogoBug, LowerThird } from '@/components/tv/OnAirGraphics'
import type { OnAirGraphic } from '@/db/schema'
import { HOLD_OPTIONS, KINDS, KIND_LABELS, LINE_LABELS, isOnAir, kickerFor, type GraphicKind, type LogoSettings } from '@/lib/on-air'

const START: OnAirResult = { ok: false, message: null }
const holdLabel = (s: number) => (s ? `Leaves after ${s} seconds` : 'Stays until you hide it')

/**
 * Prepare lower thirds, then show and hide them with one click. The small screen shows what is on air now, or
 * the wording being typed.
 */
export function OnAirPanel({
  scope,
  isEvent,
  city = null,
  live,
  graphics,
  logo,
}: {
  scope: string
  isEvent: boolean
  city?: string | null
  live: boolean
  graphics: OnAirGraphic[]
  logo: LogoSettings | null
}) {
  const [saved, save, saving] = useActionState(saveGraphic, START)
  const [controlled, control, busy] = useActionState(controlGraphic, START)
  const [editing, setEditing] = useState<OnAirGraphic | null>(null)
  const [kind, setKind] = useState<GraphicKind>('name')
  const [line1, setLine1] = useState('')
  const [line2, setLine2] = useState('')
  const [hold, setHold] = useState(0)
  const [seen, setSeen] = useState(saved)
  // Before the first tick the server's own answer stands (no hydration mismatch).
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [])

  const load = (g: OnAirGraphic | null) => {
    setEditing(g)
    setKind(g?.kind ?? kind)
    setLine1(g?.line1 ?? '')
    setLine2(g?.line2 ?? '')
    setHold(g?.holdSeconds ?? hold)
  }
  // Clear the form once a save has gone through; keep the wording if it was refused.
  if (saved !== seen) {
    setSeen(saved)
    if (saved.ok) load(null)
  }

  const onAir = graphics.find((g) => (now === null ? g.shownAt !== null : isOnAir({ shownAt: g.shownAt && new Date(Math.min(g.shownAt.getTime(), now)), hideAt: g.hideAt }, now))) ?? null
  const event = isEvent ? { city } : null
  const draft = line1.trim() ? { kicker: kickerFor(kind, event), line1, line2: line2 || null, news: kind === 'news' } : null
  const preview = draft ?? (onAir ? { kicker: kickerFor(onAir.kind, event), line1: onAir.line1, line2: onAir.line2, news: onAir.kind === 'news' } : null)
  const latest = (controlled.at ?? 0) > (saved.at ?? 0) ? controlled : saved
  const [l1, l2] = LINE_LABELS[kind]

  return (
    <section className="form-panel on-air-panel" aria-labelledby="oa-h">
      <h2 id="oa-h">Lower thirds</h2>
      {isEvent && (
        <p className="field-hint">
          {live ? 'Watch the Broadcast picture on this page and show a name when that person appears there. It runs a little behind the camera, just like the viewers’ picture.' : 'Prepare names and headlines now. You can show them once the event is live.'}
        </p>
      )}
      <div className="oa-monitor">
        <div className="oa-frame">
          {preview && <LowerThird graphic={preview} on narrow={logo?.corner === 'br'} />}
          {logo && <LogoBug logo={logo} live={isEvent} raised={Boolean(preview?.news && preview.line2)} />}
        </div>
      </div>
      <p className="oa-state" role="status">
        <span className={`status-pill ${onAir ? 'status-live' : 'status-draft'}`} data-testid="oa-status">
          {onAir ? 'On air' : 'Nothing on air'}
        </span>
        {draft ? ' The screen above previews what you are typing. ' : ' '}
        {latest.message && <span className={latest.ok ? '' : 'field-error'}>{latest.message}</span>}
      </p>

      {graphics.length > 0 && (
        <ul className="oa-list">
          {graphics.map((g) => (
            <li key={g.id} data-on={g.id === onAir?.id || undefined} data-testid="oa-item">
              <div>
                <span className="cell-sub">
                  {KIND_LABELS[g.kind]} · {holdLabel(g.holdSeconds).toLowerCase()}
                </span>
                <strong>{g.line1}</strong>
                {g.line2 && <span className="cell-sub">{g.line2}</span>}
              </div>
              <form action={control} className="action-row">
                <input type="hidden" name="id" value={g.id} />
                {g.id === onAir?.id ? (
                  <button className="btn btn-sm btn-primary" name="intent" value="hide" disabled={busy}>
                    Hide
                  </button>
                ) : (
                  <button className="btn btn-sm btn-ghost" name="intent" value="show" disabled={busy || !live}>
                    Show
                  </button>
                )}
                <button className="link-btn" type="button" onClick={() => load(g)} aria-label={`Edit ${g.line1}`}>
                  Edit
                </button>
                <button className="link-btn" name="intent" value="delete" disabled={busy} aria-label={`Delete ${g.line1}`}>
                  Delete
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={save} className="oa-form">
        <h3>{editing ? 'Correct this lower third' : 'New lower third'}</h3>
        <input type="hidden" name="scope" value={scope} />
        {editing && <input type="hidden" name="id" value={editing.id} />}
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="holdSeconds" value={hold} />
        <div className="oa-kinds" role="group" aria-label="Kind">
          {KINDS.map((k) => (
            <button key={k} type="button" className="btn btn-sm btn-ghost" aria-pressed={k === kind} onClick={() => setKind(k)}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
        <div className="field">
          <label className="label" htmlFor="oa-line1">{l1}</label>
          <input id="oa-line1" name="line1" value={line1} onChange={(e) => setLine1(e.target.value)} maxLength={90} required autoComplete="off" />
        </div>
        <div className="field">
          <label className="label" htmlFor="oa-line2">{l2}</label>
          <input id="oa-line2" name="line2" value={line2} onChange={(e) => setLine2(e.target.value)} maxLength={200} autoComplete="off" />
        </div>
        <div className="field">
          <label className="label" htmlFor="oa-hold">How long</label>
          <select id="oa-hold" value={hold} onChange={(e) => setHold(Number(e.target.value))}>
            {HOLD_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {holdLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="action-row">
          {editing ? (
            <>
              <button className="btn btn-primary" type="submit" disabled={saving}>Save correction</button>
              <button className="btn btn-ghost" type="button" onClick={() => load(null)}>Cancel</button>
            </>
          ) : (
            <>
              {/* First in the form, so the Enter key saves and never goes on air by accident. */}
              <button className="btn btn-ghost" type="submit" name="intent" value="save" disabled={saving}>Save for later</button>
              <button className="btn btn-primary" type="submit" name="intent" value="show" disabled={saving || !live}>Show now</button>
            </>
          )}
        </div>
      </form>
    </section>
  )
}
