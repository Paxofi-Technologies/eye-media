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
 * projects_mode: the same three modes for government project tracking (D40), also covered by the legal review.
 */
export const RATINGS_MODES = ['off', 'preview', 'public'] as const
export type RatingsMode = (typeof RATINGS_MODES)[number]

export const getSettings = cache(async () => {
  const rows = await db.select().from(schema.siteSettings)
  const m = new Map(rows.map((r) => [r.key, r.value]))
  const mode = (key: string): RatingsMode => {
    const v = m.get(key)
    return (RATINGS_MODES as readonly string[]).includes(v ?? '') ? (v as RatingsMode) : 'off'
  }
  const threshold = Number(m.get('rating_threshold'))
  return {
    ratingsMode: mode('ratings_mode'),
    projectsMode: mode('projects_mode'),
    ratingThreshold: Number.isInteger(threshold) && threshold >= 1 && threshold <= 1000 ? threshold : DEFAULT_RATING_THRESHOLD,
  }
})

export async function saveSetting(key: 'ratings_mode' | 'rating_threshold' | 'projects_mode', value: string, by: string) {
  await db
    .insert(schema.siteSettings)
    .values({ key, value, updatedAt: new Date(), updatedBy: by })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date(), updatedBy: by } })
}

async function visible(mode: RatingsMode): Promise<boolean> {
  if (mode === 'public') return true
  if (mode === 'off') return false
  const staff = await getCurrentStaff()
  return !!staff && !staff.mustChangePassword
}

/** Whether this visitor may see council ratings and rankings now. */
export async function ratingsVisible(): Promise<boolean> {
  return visible((await getSettings()).ratingsMode)
}

/** Whether this visitor may see and log government projects now (D40). Same modes as ratings. */
export async function projectsVisible(): Promise<boolean> {
  return visible((await getSettings()).projectsMode)
}
