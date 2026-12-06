import 'server-only'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isHttps } from './site'

/**
 * Private file storage for report photos (D28). For now the server's disk, in STORAGE_DIR: a folder OUTSIDE the
 * app folder, so uploading a new release never touches it, and outside public_html, so no file has a public address.
 * Files are only ever served through /api/media after a permission check. Cloudflare R2 replaces the disk once the
 * Cloudflare account exists; callers only use put/read/remove, so nothing else changes then.
 *
 * Unset STORAGE_DIR: a .storage folder for local development; on an https site, photo upload is switched off.
 */
export function storageDir(): string | null {
  const v = process.env.STORAGE_DIR?.trim()
  if (v) return path.resolve(v)
  return isHttps() ? null : path.resolve('.storage')
}

const KEY = /^[a-z0-9]+(\/[a-z0-9-]+)*\.(jpg)$/

function fileFor(key: string): string {
  const dir = storageDir()
  if (!dir) throw new Error('STORAGE_DIR is not set')
  if (!KEY.test(key)) throw new Error('Invalid storage key')
  return path.join(dir, key)
}

export async function putFile(key: string, bytes: Uint8Array) {
  const file = fileFor(key)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, bytes, { mode: 0o600 })
}

export const readStored = (key: string) => readFile(fileFor(key))

export async function removeFile(key: string) {
  await rm(fileFor(key), { force: true })
}
