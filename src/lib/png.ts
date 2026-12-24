/** Strict check of an uploaded PNG: real structure from start to end, sensible size, nothing hidden after it. */
export type PngResult = { width: number; height: number } | { error: string }

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
export const MAX_PNG_BYTES = 700_000
const MIN_SIDE = 32
const MAX_SIDE = 1600

export function checkPng(data: Buffer): PngResult {
  const broken = { error: 'That file is not a usable PNG image. Choose the logo again.' }
  if (data.length > MAX_PNG_BYTES) return { error: 'The image is too large. Use a simpler or smaller one.' }
  if (data.length < 57 || !data.subarray(0, 8).equals(SIGNATURE)) return broken
  if (data.readUInt32BE(8) !== 13 || data.toString('latin1', 12, 16) !== 'IHDR') return broken
  let at = 8
  let hasPixels = false
  for (;;) {
    if (at + 12 > data.length) return broken
    const size = data.readUInt32BE(at)
    const type = data.toString('latin1', at + 4, at + 8)
    at += size + 12
    if (type === 'IDAT') hasPixels = true
    if (type === 'IEND') break
  }
  if (at !== data.length || !hasPixels) return broken
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  if (width < MIN_SIDE || height < MIN_SIDE) return { error: `The image is too small (${width} × ${height}). Use a larger one.` }
  if (width > MAX_SIDE || height > MAX_SIDE) return { error: `The image is too large (${width} × ${height}).` }
  if (width / height > 8 || height / width > 2) return { error: 'The logo is too long or too tall to fit on the screen. Use a more compact version.' }
  return { width, height }
}
