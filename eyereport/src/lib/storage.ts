import 'server-only'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { r2Config, r2Delete, r2Get, r2Put } from './r2'
import { isHttps } from './site'

/**
 * Private file storage for report photos (D28, D44). Files are only ever served through /api/media after a
 * permission check; callers only use put/read/remove and never know where a file lives.
 *
 * - Cloudflare R2 (a private bucket) when the four R2_ settings are present: every new photo goes there.
 * - Otherwise the server's disk, in STORAGE_DIR: a folder outside the app folder and outside public_html.
 *
 * While moving to R2, a photo that is not in R2 yet is read from STORAGE_DIR, so nothing breaks before
 * eyereport:move-photos-to-r2 has copied the old ones across. Unset STORAGE_DIR (and no R2): a .storage folder for
 * local development; on an https site, photo upload is switched off.
 */
export function storageDir(): string | null {
  const v = process.env.STORAGE_DIR?.trim()
  if (v) return path.resolve(v)
  return isHttps() ? null : path.resolve('.storage')
}

/** Whether photos can be uploaded at all. */
export const photoStorageReady = () => !!r2Config() || !!storageDir()

const KEY = /^[a-z0-9]+(\/[a-z0-9-]+)*\.(jpg)$/

function checkKey(key: string) {
  if (!KEY.test(key)) throw new Error('Invalid storage key')
}

function fileFor(key: string): string {
  const dir = storageDir()
  if (!dir) throw new Error('STORAGE_DIR is not set')
  checkKey(key)
  return path.join(dir, key)
}

export async function putFile(key: string, bytes: Uint8Array) {
  checkKey(key)
  const r2 = r2Config()
  if (r2) return r2Put(r2, key, bytes, 'image/jpeg')
  const file = fileFor(key)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, bytes, { mode: 0o600 })
}

export async function readStored(key: string): Promise<Buffer> {
  checkKey(key)
  const r2 = r2Config()
  if (r2) {
    const bytes = await r2Get(r2, key)
    if (bytes) return bytes
    if (!storageDir()) throw new Error('Not found')
  }
  return readFile(fileFor(key))
}

/** Removes the file wherever it is (both places while moving to R2). */
export async function removeFile(key: string) {
  checkKey(key)
  const r2 = r2Config()
  if (r2) await r2Delete(r2, key)
  if (storageDir()) await rm(fileFor(key), { force: true })
}
