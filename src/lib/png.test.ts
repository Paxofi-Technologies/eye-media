import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { logoWidthPerSize } from './on-air'
import { MAX_PNG_BYTES, checkPng } from './png'

const real = readFileSync('public/on-air/logo-colour.png')
const sized = (w: number, h: number) => {
  const b = Buffer.from(real)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

describe('checkPng', () => {
  it('accepts a real PNG and reads its size', () => {
    expect(checkPng(real)).toEqual({ width: real.readUInt32BE(16), height: real.readUInt32BE(20) })
  })
  it('refuses other files, cut-off files and anything hidden after the picture', () => {
    for (const bad of [Buffer.from('<svg/>'), Buffer.alloc(200), real.subarray(0, real.length - 5), Buffer.concat([real, Buffer.from('<script>')])]) {
      expect(checkPng(bad)).toHaveProperty('error')
    }
  })
  it('refuses sizes and shapes that cannot be shown', () => {
    for (const [w, h] of [[10, 10], [1601, 500], [1600, 100], [100, 400], [4_000_000_000, 4_000_000_000]] as const) expect(checkPng(sized(w, h))).toHaveProperty('error')
    expect(checkPng(Buffer.concat([real, Buffer.alloc(MAX_PNG_BYTES)]))).toHaveProperty('error')
  })
})

it('gives logos of any shape a similar size on the picture', () => {
  expect(logoWidthPerSize(null)).toBe(0.75)
  expect(logoWidthPerSize({ width: 300, height: 100 })).toBeCloseTo(0.75, 2)
  expect(logoWidthPerSize({ width: 100, height: 100 })).toBeCloseTo(0.433, 2)
  expect(logoWidthPerSize({ width: 800, height: 100 })).toBe(1.1)
})
