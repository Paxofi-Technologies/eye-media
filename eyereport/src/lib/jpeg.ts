/**
 * Photos are re-encoded as JPEG on the phone, which already drops hidden data. The server does not rely on that:
 * it accepts only real JPEG files and removes every metadata segment (EXIF with GPS position and camera serial,
 * XMP, IPTC, comments) before storing, so a reporter's home location is never kept by accident.
 */

export const isJpeg = (b: Uint8Array) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

// APP1 (EXIF/XMP) to APP15 and COM. APP0 (JFIF) and APP14 (Adobe colour transform) are kept: decoders need them.
const DROP = (marker: number) => (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe

/** Returns the JPEG without metadata segments, or null when the file is not a well-formed JPEG. */
export function stripJpegMetadata(input: Uint8Array): Uint8Array | null {
  if (!isJpeg(input)) return null
  const parts: Uint8Array[] = [input.subarray(0, 2)]
  let i = 2
  while (i < input.length) {
    if (input[i] !== 0xff) return null
    const marker = input[i + 1]
    if (marker === undefined) return null
    if (marker === 0xff) {
      i++ // fill byte
      continue
    }
    if (marker === 0xda) {
      // Start of scan: the rest is image data.
      parts.push(input.subarray(i))
      break
    }
    if (marker === 0xd9) {
      parts.push(input.subarray(i, i + 2))
      break
    }
    const len = ((input[i + 2] ?? 0) << 8) | (input[i + 3] ?? 0)
    if (len < 2 || i + 2 + len > input.length) return null
    if (!DROP(marker)) parts.push(input.subarray(i, i + 2 + len))
    i += 2 + len
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
