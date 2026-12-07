import 'server-only'
import { cache } from 'react'
import { db, schema } from '@/db'
import { DEFAULT_RATING_THRESHOLD } from './ratings'
import { getCurrentStaff } from './staff-auth'

/**
 * Site settings an administrator changes in the staff area (Staff → Settings).
 *
 * ratings_mode: council ratings stay "off" until the legal review is signed off (ClickUp 2.13, SRS §13). "preview"
 * shows them only to signed-in staff, to check the wording and pages; "public" shows them to everyone.
 */
export const RATINGS_MODES = ['off', 'preview', 'public'] as const
export type RatingsMode = (typeof RATINGS_MODES)[number]

export const getSettings = cache(async () => {
  const rows = await db.select().from(schema.siteSettings)
  const m = new Map(rows.map((r) => [r.key, r.value]))
  const mode = m.get('ratings_mode')
  const threshold = Number(m.get('rating_threshold'))
  return {
    ratingsMode: (RATINGS_MODES as readonly string[]).includes(mode ?? '') ? (mode as RatingsMode) : 'off',
    ratingThreshold: Number.isInteger(threshold) && threshold >= 1 && threshold <= 1000 ? threshold : DEFAULT_RATING_THRESHOLD,
  }
})

export async function saveSetting(key: 'ratings_mode' | 'rating_threshold', value: string, by: string) {
  await db
    .insert(schema.siteSettings)
    .values({ key, value, updatedAt: new Date(), updatedBy: by })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date(), updatedBy: by } })
}

/** Whether this visitor may see council ratings and rankings now. */
export async function ratingsVisible(): Promise<boolean> {
  const { ratingsMode } = await getSettings()
  if (ratingsMode === 'public') return true
  if (ratingsMode === 'off') return false
  const staff = await getCurrentStaff()
  return !!staff && !staff.mustChangePassword
}
