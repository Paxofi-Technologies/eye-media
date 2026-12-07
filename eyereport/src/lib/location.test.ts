import { describe, expect, it } from 'vitest'
import { formatDistance, isPreciseLocation, mapZoomFor } from './location'

describe('phone location quality', () => {
  it('treats a network guess as an area, not a spot', () => {
    expect(isPreciseLocation(25)).toBe(true)
    expect(isPreciseLocation(1000)).toBe(true)
    expect(isPreciseLocation(50_000)).toBe(false)
    expect(isPreciseLocation(null)).toBe(false)
    expect(isPreciseLocation(0)).toBe(false)
  })
  it('says distances the way people do', () => {
    expect(formatDistance(30.4)).toBe('30 m')
    expect(formatDistance(1500)).toBe('1.5 km')
    expect(formatDistance(50_000)).toBe('50 km')
  })
  it('zooms the map out to show the whole area', () => {
    expect(mapZoomFor(20)).toBe(17)
    expect(mapZoomFor(3000)).toBe(13)
    expect(mapZoomFor(50_000)).toBe(9)
  })
})
