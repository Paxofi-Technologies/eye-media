import { describe, expect, it } from 'vitest'
import { safeNext } from './safe-next'

describe('safeNext', () => {
  it('keeps admin paths', () => {
    expect(safeNext('/admin')).toBe('/admin')
    expect(safeNext('/admin/videos?page=2')).toBe('/admin/videos?page=2')
  })
  it('refuses anything that could leave the site', () => {
    for (const v of ['//evil.example/x', 'https://evil.example', '/\\evil.example', '/admin//evil.example', '/tv', '', null, 42, '/admin/%2F%2Fevil', 'javascript:alert(1)']) {
      expect(safeNext(v)).toBe('/admin')
    }
  })
})
