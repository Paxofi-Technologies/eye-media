'use client'

import { useActionState, useCallback, useState } from 'react'
import { Field } from '@/components/Field'
import { PhotoPicker } from '@/components/PhotoPicker'
import { VideoPicker } from '@/components/VideoPicker'

export type VideoConfig = { enabled: boolean; maxBytes: number; maxMinutes: number }
import { councilLabel, councilsIn } from '@/lib/councils'
import { formatDistance, isPreciseLocation } from '@/lib/location'
import { PROGRESS_HELP, PROGRESS_LABELS, PROJECT_TYPE_LABELS, type Progress } from '@/lib/projects'
import { logProject, sendUpdate, type ProjectFormState } from './actions'

const EMPTY: ProjectFormState = { error: null, fields: {}, values: {} }

/** What the citizen saw: status, when, a note, photos and the truth statement. Shared by both forms. */
function Evidence({ f, v, now, maxPhotos, photosEnabled, video, onBusy, onVideoBusy }: { f: Record<string, string>; v: Record<string, string>; now: string; maxPhotos: number; photosEnabled: boolean; video: VideoConfig; onBusy: (b: boolean) => void; onVideoBusy: (b: boolean) => void }) {
  return (
    <>
      <div className="form-section">
        <h2>What you saw</h2>
        <fieldset className="field" aria-describedby={f.progress ? 'progress-error' : undefined}>
          <legend>What state is the project in?</legend>
          {(Object.keys(PROGRESS_LABELS) as Progress[]).map((k) => (
            <label key={k} className="check" htmlFor={`progress-${k}`}>
              <input id={`progress-${k}`} type="radio" name="progress" value={k} defaultChecked={v.progress === k} key={`p-${k}-${v.progress}`} />
              <span>
                <strong>{PROGRESS_LABELS[k]}</strong>: {PROGRESS_HELP[k]}
              </span>
            </label>
          ))}
          {f.progress && (
            <div className="field-error" id="progress-error">
              {f.progress}
            </div>
          )}
        </fieldset>
        <Field id="observedAt" label="When did you see it? (Lagos time)" error={f.observedAt}>
          {(p) => <input {...p} name="observedAt" type="datetime-local" required max={now} defaultValue={v.observedAt ?? now} />}
        </Field>
        <Field id="note" label="What did you see?" hint="E.g. “Only a signboard, no drilling rig or pipes.” Do not include phone numbers or addresses of private people." error={f.note}>
          {(p) => <textarea {...p} name="note" required rows={4} maxLength={2000} defaultValue={v.note ?? ''} />}
        </Field>
      </div>
      <div className="form-section">
        <h2>Photos (recommended)</h2>
        <PhotoPicker max={maxPhotos} enabled={photosEnabled} onBusy={onBusy} />
      </div>
      {video.enabled && (
        <div className="form-section">
          <h2>Video (optional)</h2>
          <VideoPicker enabled maxBytes={video.maxBytes} maxMinutes={video.maxMinutes} onBusy={onVideoBusy} />
        </div>
      )}
      <div className="form-section">
        <div className="field">
          <label className="check" htmlFor="truthful">
            <input id="truthful" name="truthful" type="checkbox" required defaultChecked={v.truthful === 'on'} key={`t-${v.truthful}`} aria-invalid={f.truthful ? true : undefined} />
            <span>This is what I saw myself, and I took the photos or have the right to share them.</span>
          </label>
          {f.truthful && <div className="field-error">{f.truthful}</div>}
        </div>
      </div>
    </>
  )
}

export function NewProjectForm({ states, now, maxPhotos, photosEnabled, video, preset }: { states: string[]; now: string; maxPhotos: number; photosEnabled: boolean; video: VideoConfig; preset: { state?: string; council?: string } }) {
  const [state, action, pending] = useActionState(logProject, EMPTY)
  const [photoBusy, setBusy] = useState(false)
  const [videoBusy, setVideoBusy] = useState(false)
  const busy = photoBusy || videoBusy
  const onBusy = useCallback((b: boolean) => setBusy(b), [])
  const onVideoBusy = useCallback((b: boolean) => setVideoBusy(b), [])
  const f = state.fields
  const v = state.error ? state.values : { ...preset, ...state.values }
  const [chosenState, setChosenState] = useState(v.state ?? '')
  const [spot, setSpot] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null)
  const [locating, setLocating] = useState<string | null>(null)

  function locate() {
    if (!('geolocation' in navigator)) return setLocating('Your browser cannot share its location. Describe the place instead.')
    setLocating('Finding your location…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSpot({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy })
        setLocating(null)
      },
      () => setLocating('Location was not shared. That is fine: describe the place instead.'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  return (
    <form action={action} className="form-card" noValidate data-testid="project-form">
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <div className="form-section">
        <h2>The project</h2>
        <Field id="type" label="What kind of project?" error={f.type}>
          {(p) => (
            <select {...p} name="type" required defaultValue={v.type ?? ''} key={`ty-${v.type}`}>
              <option value="" disabled>
                Choose one
              </option>
              {Object.entries(PROJECT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="title" label="Name of the project" hint="As people know it, e.g. “Borehole at Ward 3 primary school”." error={f.title}>
          {(p) => <input {...p} name="title" required maxLength={150} defaultValue={v.title ?? ''} />}
        </Field>
        <Field id="description" label="About the project" hint="What was promised, by whom, and why it matters to the community." error={f.description}>
          {(p) => <textarea {...p} name="description" required rows={5} maxLength={5000} defaultValue={v.description ?? ''} />}
        </Field>
      </div>

      <div className="form-section">
        <h2>Where</h2>
        <div className="field-row">
          <Field id="state" label="State" error={f.state}>
            {(p) => (
              <select {...p} name="state" required defaultValue={v.state ?? ''} key={`s-${v.state}`} onChange={(e) => setChosenState(e.target.value)}>
                <option value="" disabled>
                  Choose a state
                </option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id="council" label="Local government (LGA or LCDA)" error={f.council}>
            {(p) => (
              <select {...p} name="council" required defaultValue={v.council ?? ''} key={`c-${chosenState}-${v.council}`} disabled={!chosenState}>
                <option value="" disabled>
                  {chosenState ? 'Choose the local government' : 'Choose the state first'}
                </option>
                {councilsIn(chosenState).map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.kind === 'lga' ? c.name : councilLabel(c)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field id="locationText" label="Where is it?" hint="Street, landmark or community. This is shown publicly." error={f.locationText}>
          {(p) => <input {...p} name="locationText" required maxLength={200} defaultValue={v.locationText ?? ''} />}
        </Field>
        <input type="hidden" name="latitude" value={spot?.latitude ?? ''} />
        <input type="hidden" name="longitude" value={spot?.longitude ?? ''} />
        <input type="hidden" name="accuracy" value={spot?.accuracy ?? ''} />
        <div className="field">
          {spot ? (
            <p className="field-hint" data-testid="location-added">
              {isPreciseLocation(spot.accuracy)
                ? `Location added (accurate to about ${formatDistance(spot.accuracy)}). The public sees the area, to about 100 m. `
                : `Your device only found your approximate area (within about ${formatDistance(spot.accuracy)}), so it will not be shown on a map. `}
              <button type="button" className="link-button" onClick={() => setSpot(null)}>
                Remove it
              </button>
            </p>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={locate}>
              Add my current location (if you are at the site)
            </button>
          )}
          {locating && (
            <p className="field-hint" role="status">
              {locating}
            </p>
          )}
        </div>
      </div>

      <div className="form-section">
        <h2>What is known (optional)</h2>
        <div className="field-row">
          <Field id="contractor" label="Contractor" error={f.contractor}>
            {(p) => <input {...p} name="contractor" maxLength={150} defaultValue={v.contractor ?? ''} />}
          </Field>
          <Field id="budget" label="Budget or contract sum" hint="E.g. ₦45 million." error={f.budget}>
            {(p) => <input {...p} name="budget" maxLength={60} defaultValue={v.budget ?? ''} />}
          </Field>
        </div>
        <Field id="startedOn" label="Month work started or was announced" error={f.startedOn}>
          {(p) => <input {...p} name="startedOn" type="month" max={now.slice(0, 7)} defaultValue={v.startedOn ?? ''} />}
        </Field>
        <Field id="source" label="Where does this information come from?" hint="Needed if you give a contractor, budget or date, e.g. “signboard at the site”, a budget document or a news story." error={f.source}>
          {(p) => <input {...p} name="source" maxLength={300} defaultValue={v.source ?? ''} />}
        </Field>
      </div>

      <Evidence f={f} v={v} now={now} maxPhotos={maxPhotos} photosEnabled={photosEnabled} video={video} onBusy={onBusy} onVideoBusy={onVideoBusy} />
      <div className="form-section">
        <button className="btn btn-primary" type="submit" disabled={pending || busy} data-testid="project-submit">
          {pending ? 'Sending…' : busy ? 'Waiting for uploads…' : 'Send project'}
        </button>
      </div>
    </form>
  )
}

export function UpdateForm({ reference, now, maxPhotos, photosEnabled, video }: { reference: string; now: string; maxPhotos: number; photosEnabled: boolean; video: VideoConfig }) {
  const [state, action, pending] = useActionState(sendUpdate, EMPTY)
  const [photoBusy, setBusy] = useState(false)
  const [videoBusy, setVideoBusy] = useState(false)
  const busy = photoBusy || videoBusy
  const onBusy = useCallback((b: boolean) => setBusy(b), [])
  const onVideoBusy = useCallback((b: boolean) => setVideoBusy(b), [])
  return (
    <form action={action} className="form-card" noValidate data-testid="update-form">
      <input type="hidden" name="reference" value={reference} />
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <Evidence f={state.fields} v={state.values} now={now} maxPhotos={maxPhotos} photosEnabled={photosEnabled} video={video} onBusy={onBusy} onVideoBusy={onVideoBusy} />
      <div className="form-section">
        <button className="btn btn-primary" type="submit" disabled={pending || busy} data-testid="update-submit">
          {pending ? 'Sending…' : busy ? 'Waiting for uploads…' : 'Send update'}
        </button>
      </div>
    </form>
  )
}
