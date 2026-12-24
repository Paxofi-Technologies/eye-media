import 'server-only'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { cached } from './data-cache'
import type { Brand, BrandImage } from './on-air'
import { MAX_PNG_BYTES, checkPng } from './png'

/**
 * The uploaded Eye TV logo and symbol (D26). Kept in the database, so they survive a new release (which replaces
 * the app's files) and are part of the database backup.
 */
export type BrandKind = keyof Brand
/** The logo as Mux fetches it: always the current one, at an address that never changes. */
export const STAMP_PATH = '/api/brand/stamp.png'

/** Shared for a minute; cleared at once when staff change it. */
export const getBrand = cached('brand', 60_000, async (): Promise<Brand> => {
  const t = schema.brandImages
  const rows = await db.select({ kind: t.kind, hash: t.hash, width: t.width, height: t.height }).from(t)
  const pick = (kind: BrandKind): BrandImage | null => {
    const r = rows.find((x) => x.kind === kind)
    return r ? { url: `/api/brand/${kind}-${r.hash}.png`, width: r.width, height: r.height } : null
  }
  return { logo: pick('logo'), symbol: pick('symbol') }
})

export const getBrandFile = cached('brand-file', 60_000, async (kind: BrandKind) => (await db.query.brandImages.findFirst({ where: eq(schema.brandImages.kind, kind) })) ?? null)

/** The built-in logo files, for stamping when nothing was uploaded. */
export const builtInLogo = (look: 'colour' | 'white') =>
  readFile(look === 'white' ? path.join(process.cwd(), 'public/on-air/logo-white.png') : path.join(process.cwd(), 'public/on-air/logo-colour.png'))

type Upload = { data: Buffer; width: number; height: number }
export async function readUpload(file: unknown): Promise<Upload | { error: string }> {
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose an image first.' }
  if (file.size > MAX_PNG_BYTES) return { error: 'The image is too large. Use a simpler or smaller one.' }
  const data = Buffer.from(await file.arrayBuffer())
  const checked = checkPng(data)
  return 'error' in checked ? checked : { data, ...checked }
}

export async function saveBrandImage(kind: BrandKind, image: Upload) {
  const row = { ...image, hash: createHash('sha256').update(image.data).digest('hex').slice(0, 16), updatedAt: new Date() }
  await db.insert(schema.brandImages).values({ kind, ...row }).onDuplicateKeyUpdate({ set: row })
}

export const removeBrandImage = (kind: BrandKind) => db.delete(schema.brandImages).where(eq(schema.brandImages.kind, kind))
