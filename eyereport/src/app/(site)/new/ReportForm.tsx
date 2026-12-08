'use client'

import { councilLabel, councilsIn } from '@/lib/councils'
import { formatDistance, isPreciseLocation } from '@/lib/location'
import { useActionState, useState } from 'react'
import { Field } from '@/components/Field'
import { VideoPicker } from '@/components/VideoPicker'
import { createReport, type ReportFormState } from './actions'

type Category = { slug: string; name: string; group: 'election' | 'community' }
type Photo = { key: string; id: string | null; preview: string; error: string | null }
type Spot = { latitude: number; longitude: number; accuracy: number }

const MAX_SIDE = 2048

/** Shrinks a photo on the phone and re-encodes it as JPEG, which also drops hidden data such as GPS position. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  if (!blob) throw new Error('This photo could not be read.')
  return blob
}

export function ReportForm({
  categories,
  states,
  now,
  maxPhotos,
  photosEnabled,
  video,
}: {
  categories: Category[]
  states: string[]
  now: string
  maxPhotos: number
  photosEnabled: boolean
  video: { enabled: boolean; maxBytes: number; maxMinutes: number }
}) {
  const [state, action, pending] = useActionState<ReportFormState, FormData>(createReport, { error: null, fields: {}, values: {} })
  const [photos, setPhotos] = useState<Photo[]>([])
  const [spot, setSpot] = useState<Spot | null>(null)
  const [locating, setLocating] = useState<string | null>(null)
  // Errors from the last attempt disappear field by field as the citizen fixes them.
  const [edited, setEdited] = useState<{ for: ReportFormState; names: Set<string> }>({ for: state, names: new Set() })
  const fixed = edited.for === state ? edited.names : new Set<string>()
  const f = Object.fromEntries(Object.entries(state.fields).filter(([k]) => !fixed.has(k)))
  const v = state.values
  const [chosenState, setChosenState] = useState(v.state ?? '')
  const onEdit = (e: React.FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLInputElement).name
    if (name && state.fields[name] && !fixed.has(name)) setEdited({ for: state, names: new Set([...fixed, name]) })
  }
  const [videoBusy, setVideoBusy] = useState(false)
  const uploading = photos.some((p) => !p.id && !p.error) || videoBusy

  async function addPhotos(files: FileList | null) {
    if (!files) return
    const room = maxPhotos - photos.filter((p) => !p.error).length
    for (const file of Array.from(files).slice(0, Math.max(0, room))) {
      const key = crypto.randomUUID()
      let blob: Blob
      try {
        blob = await shrink(file)
      } catch {
        setPhotos((ps) => [...ps, { key, id: null, preview: '', error: `${file.name}: this file is not a photo we can use.` }])
        continue
      }
      const preview = URL.createObjectURL(blob)
      setPhotos((ps) => [...ps, { key, id: null, preview, error: null }])
      try {
        const res = await fetch('/api/uploads/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob })
        const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string }
        if (!res.ok || !body.id) throw new Error(body.error ?? 'Upload failed. Check your connection and try again.')
        setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, id: body.id! } : p)))
      } catch (e) {
        setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, error: e instanceof Error ? e.message : 'Upload failed.' } : p)))
      }
    }
  }

  async function removePhoto(p: Photo) {
    setPhotos((ps) => ps.filter((x) => x.key !== p.key))
    if (p.preview) URL.revokeObjectURL(p.preview)
    if (p.id) await fetch(`/api/uploads/photo/${p.id}`, { method: 'DELETE' }).catch(() => undefined)
  }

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
    <form action={action} className="form-card" noValidate onInput={onEdit} onChange={onEdit}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}

      <div className="form-section">
        <Field id="category" label="What kind of incident?" error={f.category}>
          {(p) => (
            <select {...p} name="category" required defaultValue={v.category ?? ''} key={`c-${v.category}`}>
              <option value="" disabled>
                Choose one
              </option>
              <optgroup label="In your community">
                {categories.filter((c) => c.group === 'community').map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </optgroup>
              <optgroup label="Elections">
                {categories.filter((c) => c.group === 'election').map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </optgroup>
            </select>
          )}
        </Field>
        <Field id="title" label="Title" hint="One line, e.g. “Burst pipe flooding Allen Avenue since Monday”." error={f.title}>
          {(p) => <input {...p} name="title" required maxLength={150} defaultValue={v.title ?? ''} />}
        </Field>
        <Field id="description" label="What happened?" hint="Who, what, and what you saw yourself. Do not include phone numbers or addresses of private people." error={f.description}>
          {(p) => <textarea {...p} name="description" required rows={6} maxLength={5000} defaultValue={v.description ?? ''} />}
        </Field>
        <Field id="occurredAt" label="When did it happen? (Lagos time)" error={f.occurredAt}>
          {(p) => <input {...p} name="occurredAt" type="datetime-local" required max={now} defaultValue={v.occurredAt ?? now} />}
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
                  <option key={s} value={s}>{s}</option>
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
        <Field id="area" label="Area or neighbourhood (optional)" hint="E.g. Ojota, Bode Thomas, Wuse 2." error={f.area}>
          {(p) => <input {...p} name="area" maxLength={120} defaultValue={v.area ?? ''} />}
        </Field>
        <Field id="locationText" label="Street, landmark or address" error={f.locationText}>
          {(p) => <input {...p} name="locationText" required maxLength={200} defaultValue={v.locationText ?? ''} />}
        </Field>
        <Field id="pollingUnit" label="Polling unit (election reports, optional)" hint="Name or number, e.g. PU 012, Ward 4." error={f.pollingUnit}>
          {(p) => <input {...p} name="pollingUnit" maxLength={120} defaultValue={v.pollingUnit ?? ''} />}
        </Field>
        <input type="hidden" name="latitude" value={spot?.latitude ?? ''} />
        <input type="hidden" name="longitude" value={spot?.longitude ?? ''} />
        <input type="hidden" name="accuracy" value={spot?.accuracy ?? ''} />
        <div className="field">
          {spot ? (
            <p className="field-hint" data-testid="location-added">
              {isPreciseLocation(spot.accuracy) ? (
                <>
                  Your location is added (accurate to about {formatDistance(spot.accuracy)}). Only our editors see the exact spot; the public map
                  shows the area.{' '}
                </>
              ) : (
                <>
                  Your device could only find your approximate area (within about {formatDistance(spot.accuracy)}), so editors will rely on the
                  address you type. For the exact spot, turn on location (GPS) on your phone and try again.{' '}
                </>
              )}
              <button type="button" className="link-button" onClick={() => setSpot(null)}>Remove it</button>
            </p>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={locate}>
              Add my current location
            </button>
          )}
          {locating && <p className="field-hint" role="status">{locating}</p>}
        </div>
      </div>

      <div className="form-section">
        <h2>Photos (optional)</h2>
        {photosEnabled ? (
          <>
            <p className="field-hint" style={{ marginTop: 0 }}>
              Up to {maxPhotos} photos. They are made smaller before sending to save your data, and hidden details such as the location stored
              in the photo are removed.
            </p>
            {photos.length > 0 && (
              <ul className="photo-list">
                {photos.map((p) => (
                  <li key={p.key}>
                    {p.preview ? <img src={p.preview} alt="" /> : <span className="photo-missing" />}
                    <span className="photo-state" role="status">
                      {p.error ?? (p.id ? 'Added' : 'Uploading…')}
                    </span>
                    <button type="button" className="link-button" onClick={() => removePhoto(p)}>
                      Remove
                    </button>
                    {p.id && <input type="hidden" name="photos" value={p.id} />}
                  </li>
                ))}
              </ul>
            )}
            {photos.filter((p) => !p.error).length < maxPhotos && (
              <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                Add photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="visually-hidden"
                  data-testid="photo-input"
                  onChange={(e) => {
                    void addPhotos(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </>
        ) : (
          <p className="field-hint">Photo upload is not available yet.</p>
        )}
      </div>

      {video.enabled && (
        <div className="form-section">
          <h2>Video (optional)</h2>
          <VideoPicker enabled maxBytes={video.maxBytes} maxMinutes={video.maxMinutes} onBusy={setVideoBusy} />
        </div>
      )}

      <div className="form-section">
        <div className="field">
          <label className="check" htmlFor="showName">
            <input id="showName" name="showName" type="checkbox" defaultChecked={v.showName === 'on'} key={`n-${v.showName}`} />
            <span>Show my name with this report when it is published. If you leave this unticked, it says “EyeReport citizen”.</span>
          </label>
        </div>
        <div className="field">
          <label className="check" htmlFor="truthful">
            <input
              id="truthful"
              name="truthful"
              type="checkbox"
              required
              defaultChecked={v.truthful === 'on'}
              key={`t-${v.truthful}`}
              aria-invalid={f.truthful ? true : undefined}
              aria-describedby={f.truthful ? 'truthful-error' : undefined}
            />
            <span>This report is true to the best of my knowledge, and I took the photos myself or have the right to share them.</span>
          </label>
          {f.truthful && (
            <div className="field-error" id="truthful-error">
              {f.truthful}
            </div>
          )}
        </div>
        <button className="btn btn-primary" type="submit" disabled={pending || uploading}>
          {pending ? 'Sending…' : uploading ? 'Waiting for uploads…' : 'Send report'}
        </button>
      </div>
    </form>
  )
}
