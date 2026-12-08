import { mkdtempSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain JavaScript test helper
import { startMockR2 } from '../../scripts/mock-r2.mjs'
import { r2Config, r2Delete, r2Exists, r2Get, r2Put, signV4, type R2Config } from './r2'

vi.mock('server-only', () => ({}))

describe('signV4', () => {
  it("matches AWS's published GET Object example", () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html (Example: GET Object)
    const auth = signV4({
      method: 'GET',
      path: '/test.txt',
      headers: {
        host: 'examplebucket.s3.amazonaws.com',
        range: 'bytes=0-9',
        'x-amz-content-sha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'x-amz-date': '20130524T000000Z',
      },
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      service: 's3',
    })
    expect(auth).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    )
  })
})

describe('r2Config', () => {
  it('needs all four settings and builds the account endpoint', () => {
    const env = { R2_ACCOUNT_ID: 'abc123', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'eyereport-media' }
    expect(r2Config(env as unknown as NodeJS.ProcessEnv)?.endpoint).toBe('https://abc123.r2.cloudflarestorage.com')
    expect(r2Config({ ...env, R2_BUCKET: ' ' } as unknown as NodeJS.ProcessEnv)).toBeNull()
  })
})

describe('R2 client and photo storage', () => {
  let mock: { url: string; objects: Map<string, { body: Buffer }>; close: () => Promise<void> }
  let cfg: R2Config
  const dir = mkdtempSync(path.join(tmpdir(), 'er-store-'))
  beforeAll(async () => {
    mock = await startMockR2({ accessKeyId: 'test-id', bucket: 'eyereport-media' })
    cfg = { endpoint: mock.url, bucket: 'eyereport-media', accessKeyId: 'test-id', secretAccessKey: 'test-secret' }
  })
  afterAll(async () => {
    await mock.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('stores, reads, checks and deletes an object', async () => {
    const key = 'photos/2026/12/abc-def.jpg'
    await r2Put(cfg, key, new Uint8Array([1, 2, 3]), 'image/jpeg')
    expect(await r2Exists(cfg, key)).toBe(true)
    expect([...((await r2Get(cfg, key)) ?? [])]).toEqual([1, 2, 3])
    await r2Delete(cfg, key)
    expect(await r2Get(cfg, key)).toBeNull()
    expect(await r2Exists(cfg, key)).toBe(false)
  })

  it('reports a wrong key or bucket without revealing secrets', async () => {
    await expect(r2Put({ ...cfg, accessKeyId: 'wrong' }, 'a.jpg', new Uint8Array([1]), 'image/jpeg')).rejects.toThrow('AccessDenied')
    await expect(r2Put({ ...cfg, bucket: 'other' }, 'a.jpg', new Uint8Array([1]), 'image/jpeg')).rejects.toThrow('NoSuchBucket')
  })

  it('writes new photos to R2 and still reads old ones from the disk until they are moved', async () => {
    Object.assign(process.env, { R2_ENDPOINT: mock.url, R2_ACCESS_KEY_ID: 'test-id', R2_SECRET_ACCESS_KEY: 'test-secret', R2_BUCKET: 'eyereport-media', STORAGE_DIR: dir })
    const { putFile, readStored, removeFile } = await import('./storage')
    await putFile('photos/2026/12/new.jpg', new Uint8Array([9]))
    expect(mock.objects.has('photos/2026/12/new.jpg')).toBe(true)
    expect(existsSync(path.join(dir, 'photos/2026/12/new.jpg'))).toBe(false)

    mkdirSync(path.join(dir, 'photos/2026/11'), { recursive: true })
    writeFileSync(path.join(dir, 'photos/2026/11/old.jpg'), Buffer.from([7]))
    expect([...(await readStored('photos/2026/11/old.jpg'))]).toEqual([7])
    await removeFile('photos/2026/11/old.jpg')
    expect(existsSync(path.join(dir, 'photos/2026/11/old.jpg'))).toBe(false)
    await expect(readStored('photos/2026/11/old.jpg')).rejects.toThrow()
    await expect(putFile('../etc/passwd', new Uint8Array([1]))).rejects.toThrow('Invalid storage key')
    for (const k of ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'STORAGE_DIR']) delete process.env[k]
  })
})
