import { describe, expect, it } from 'vitest'
import { isJpeg, stripJpegMetadata } from './jpeg'

const seg = (marker: number, body: number[]) => [0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff, ...body]
const exif = seg(0xe1, [...Buffer.from('Exif\0\0GPS-LAT-6.52'), 1, 2, 3])
const jfif = seg(0xe0, [...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0])
const comment = seg(0xfe, [...Buffer.from('taken at home')])
const scan = [0xff, 0xda, 0, 4, 9, 9, 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]

describe('stripJpegMetadata', () => {
  it('removes EXIF and comments, keeps JFIF and the image', () => {
    const file = Uint8Array.from([0xff, 0xd8, ...jfif, ...exif, ...comment, ...scan])
    const out = stripJpegMetadata(file)!
    expect(Array.from(out)).toEqual([0xff, 0xd8, ...jfif, ...scan])
    expect(Buffer.from(out).includes('GPS')).toBe(false)
  })

  it('refuses files that are not JPEG or are cut short', () => {
    expect(stripJpegMetadata(Buffer.from('<svg onload=alert(1)>'))).toBeNull()
    expect(stripJpegMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x10, 0x00, 1]))).toBeNull()
    expect(isJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe(false)
  })
})
