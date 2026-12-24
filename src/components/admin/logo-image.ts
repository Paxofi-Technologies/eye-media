/**
 * Turns the chosen file (PNG, SVG, JPG or WebP) into a clean PNG in the browser: empty edges cut off, sized for
 * the screen. Only the redrawn picture is uploaded, never the original file.
 */
const MAX_W = 1200
const MAX_H = 600
const MAX_BYTES = 650_000

export type PreparedLogo = { file: File; url: string; width: number; height: number; solid: boolean }

const isSvg = (f: File) => f.type === 'image/svg+xml' || f.name.toLowerCase().endsWith('.svg')

/** Some browsers cannot draw an SVG that has no width and height, so set them from its viewBox. */
async function sizedSvg(file: File): Promise<Blob> {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('unreadable')
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const w = box?.[2] || parseFloat(root.getAttribute('width') ?? '')
  const h = box?.[3] || parseFloat(root.getAttribute('height') ?? '')
  if (!(w > 0 && h > 0)) throw new Error('unreadable')
  const scale = Math.min((MAX_W * 1.5) / w, (MAX_H * 1.5) / h)
  root.setAttribute('width', String(Math.round(w * scale)))
  root.setAttribute('height', String(Math.round(h * scale)))
  return new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })
}

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

export async function prepareLogo(file: File): Promise<PreparedLogo> {
  if (file.size > 20_000_000) throw new Error('That file is over 20 MB. Choose a smaller one.')
  const unreadable = new Error('This file could not be read as an image. Use a PNG or SVG.')
  const img = new Image()
  const src = URL.createObjectURL(isSvg(file) ? await sizedSvg(file).catch(() => Promise.reject(unreadable)) : file)
  try {
    img.src = src
    await img.decode().catch(() => Promise.reject(unreadable))
    // Work on a copy of at most 2400 pixels a side, so a huge picture cannot exhaust a phone.
    const fit = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
    const { canvas: full, ctx } = canvasOf(img.naturalWidth * fit, img.naturalHeight * fit)
    ctx.drawImage(img, 0, 0, full.width, full.height)

    const { data } = ctx.getImageData(0, 0, full.width, full.height)
    let left = full.width
    let top = full.height
    let right = -1
    let bottom = -1
    let clear = false
    for (let y = 0, i = 3; y < full.height; y++) {
      for (let x = 0; x < full.width; x++, i += 4) {
        if (data[i]! <= 8) {
          clear = true
          continue
        }
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        bottom = y
      }
    }
    if (right < 0) throw new Error('This image is empty.')
    const w = right - left + 1
    const h = bottom - top + 1

    for (let scale = Math.min(1, MAX_W / w, MAX_H / h); ; scale *= 0.75) {
      const { canvas, ctx: out } = canvasOf(w * scale, h * scale)
      out.drawImage(full, left, top, w, h, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
      if (!blob) throw unreadable
      if (blob.size <= MAX_BYTES) {
        return { file: new File([blob], 'logo.png', { type: 'image/png' }), url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, solid: !clear }
      }
    }
  } finally {
    URL.revokeObjectURL(src)
  }
}
