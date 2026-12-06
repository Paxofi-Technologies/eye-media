import { describe, expect, it } from 'vitest'
import { purgeRejected, retentionCutoff, type ExpiredVideo, type RetentionDeps } from './retention'

const NOW = new Date('2026-12-06T12:00:00Z')

function fakes(rows: ExpiredVideo[], opts: { failAsset?: string } = {}) {
  const log: string[] = []
  let cutoffSeen: Date | null = null
  const deps: RetentionDeps = {
    findExpired: async (cutoff) => {
      cutoffSeen = cutoff
      return rows
    },
    deleteAsset: async (id) => {
      if (id === opts.failAsset) throw new Error('Mux unavailable')
      log.push(`asset:${id}`)
    },
    deleteVideo: async (id) => void log.push(`video:${id}`),
    audit: async (v) => void log.push(`audit:${v.id}`),
  }
  return { deps, log, cutoff: () => cutoffSeen }
}

describe('purgeRejected', () => {
  it('uses a cutoff 90 days back', async () => {
    const f = fakes([])
    await purgeRejected(f.deps, NOW)
    expect(f.cutoff()?.toISOString()).toBe('2026-09-07T12:00:00.000Z')
    expect(retentionCutoff(NOW).toISOString()).toBe('2026-09-07T12:00:00.000Z')
  })

  it('deletes the Mux asset first, then the video, then records it', async () => {
    const f = fakes([
      { id: 'v1', title: 'A', muxAssetId: 'asset1' },
      { id: 'v2', title: 'B', muxAssetId: null },
    ])
    const r = await purgeRejected(f.deps, NOW)
    expect(f.log).toEqual(['asset:asset1', 'video:v1', 'audit:v1', 'video:v2', 'audit:v2'])
    expect(r).toEqual({ deleted: ['v1', 'v2'], failed: [] })
  })

  it('keeps a video whose media cannot be deleted yet, and carries on with the rest', async () => {
    const f = fakes(
      [
        { id: 'v1', title: 'A', muxAssetId: 'bad' },
        { id: 'v2', title: 'B', muxAssetId: 'ok' },
      ],
      { failAsset: 'bad' },
    )
    const r = await purgeRejected(f.deps, NOW)
    expect(f.log).toEqual(['asset:ok', 'video:v2', 'audit:v2'])
    expect(r.deleted).toEqual(['v2'])
    expect(r.failed).toEqual([{ id: 'v1', error: 'Mux unavailable' }])
  })
})
