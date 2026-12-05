import { describe, expect, it } from 'vitest'
import { cached, invalidatePublicData } from './data-cache'

function counter() {
  let calls = 0
  const fn = async (x: number) => {
    calls++
    return { x, calls }
  }
  return { fn, calls: () => calls }
}

describe('cached', () => {
  it('runs a query once per TTL and per key', async () => {
    let t = 1_000
    const c = counter()
    const get = cached('t1', 5_000, c.fn, { now: () => t })
    await get(1)
    await get(1)
    await get(2)
    expect(c.calls()).toBe(2)
    t += 5_001
    await get(1)
    expect(c.calls()).toBe(3)
  })

  it('shares one query between concurrent callers', async () => {
    const c = counter()
    const get = cached('t2', 5_000, c.fn)
    const [a, b] = await Promise.all([get(1), get(1)])
    expect(a).toBe(b)
    expect(c.calls()).toBe(1)
  })

  it('is cleared by invalidatePublicData, including a query still running', async () => {
    const c = counter()
    const get = cached('t3', 60_000, c.fn)
    await get(1)
    invalidatePublicData()
    await get(1)
    expect(c.calls()).toBe(2)

    const running = get(2)
    invalidatePublicData()
    await running
    await get(2)
    expect(c.calls()).toBe(4)
  })

  it('does not cache failures', async () => {
    let fail = true
    const get = cached('t4', 60_000, async () => {
      if (fail) throw new Error('db down')
      return 'ok'
    })
    await expect(get()).rejects.toThrow('db down')
    fail = false
    await expect(get()).resolves.toBe('ok')
  })

  it('keeps at most max keys, dropping the oldest', async () => {
    const c = counter()
    const get = cached('t5', 60_000, c.fn, { max: 2 })
    await get(1)
    await get(2)
    await get(3)
    await get(3)
    await get(2)
    expect(c.calls()).toBe(3)
    await get(1)
    expect(c.calls()).toBe(4)
  })
})
