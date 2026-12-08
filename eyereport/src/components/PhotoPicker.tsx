'use client'

import { useEffect, useState } from 'react'
import { PHOTO_MAX_SIDE } from '@/lib/report-validation'

type Photo = { key: string; id: string | null; preview: string; error: string | null }

/** Shrinks a photo on the phone and re-encodes it as JPEG, which also drops hidden data such as GPS position. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  if (!blob) throw new Error('This photo could not be read.')
  return blob
}

/**
 * Photo upload for a form: each photo is uploaded as soon as it is chosen and the form sends only the ids, as hidden
 * `photos` fields. Tells the form while an upload is still running.
 */
export function PhotoPicker({ max, enabled, onBusy }: { max: number; enabled: boolean; onBusy: (busy: boolean) => void }) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const busy = photos.some((p) => !p.id && !p.error)
  useEffect(() => onBusy(busy), [busy, onBusy])

  async function add(files: FileList | null) {
    if (!files) return
    const room = max - photos.filter((p) => !p.error).length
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

  async function remove(p: Photo) {
    setPhotos((ps) => ps.filter((x) => x.key !== p.key))
    if (p.preview) URL.revokeObjectURL(p.preview)
    if (p.id) await fetch(`/api/uploads/photo/${p.id}`, { method: 'DELETE' }).catch(() => undefined)
  }

  if (!enabled) return <p className="field-hint">Photo upload is not available yet.</p>
  return (
    <>
      <p className="field-hint" style={{ marginTop: 0 }}>
        Up to {max} photos. They are made smaller before sending to save your data, and hidden details such as the location stored in the photo are
        removed.
      </p>
      {photos.length > 0 && (
        <ul className="photo-list">
          {photos.map((p) => (
            <li key={p.key}>
              {p.preview ? <img src={p.preview} alt="" /> : <span className="photo-missing" />}
              <span className="photo-state" role="status">
                {p.error ?? (p.id ? 'Added' : 'Uploading…')}
              </span>
              <button type="button" className="link-button" onClick={() => remove(p)}>
                Remove
              </button>
              {p.id && <input type="hidden" name="photos" value={p.id} />}
            </li>
          ))}
        </ul>
      )}
      {photos.filter((p) => !p.error).length < max && (
        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
          Add photos
          <input
            type="file"
            accept="image/*"
            multiple
            className="visually-hidden"
            data-testid="photo-input"
            onChange={(e) => {
              void add(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      )}
    </>
  )
}
