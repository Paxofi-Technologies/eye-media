'use server'

import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { councilPath, findCouncil, stateBySlug } from '@/lib/councils'
import { councilsRatedIn, myRating, saveRating } from '@/lib/council-ratings'
import { RateLimiter } from '@/lib/rate-limit'
import { AREA_KEYS, MAX_COUNCILS_PER_MONTH, lagosMonth, ratingSchema } from '@/lib/ratings'
import { ratingsVisible } from '@/lib/settings'

export type RateFormState = { error: string | null; values: Record<string, string> }

const savesPerCitizen = new RateLimiter(30, 60 * 60_000)

/** Saves this month's rating of a council by the signed-in citizen (SRS FR-16). One per council per month; again replaces it. */
export async function rateCouncil(_prev: RateFormState, formData: FormData): Promise<RateFormState> {
  const values = Object.fromEntries(['comment', ...AREA_KEYS].map((k) => [k, String(formData.get(k) ?? '').slice(0, 600)]))
  const s = stateBySlug(String(formData.get('stateSlug') ?? ''))
  const council = s ? findCouncil(s.state, String(formData.get('council') ?? '')) : null
  if (!council) return { error: 'That local government was not found.', values }
  const here = `${councilPath(council)}/rate`
  const citizen = await getCurrentCitizen()
  if (!citizen) redirect(`/login?next=${encodeURIComponent(here)}`)
  if (!(await ratingsVisible())) return { error: 'Ratings are not open at the moment.', values }
  if (!savesPerCitizen.hit(citizen.id)) return { error: 'Too many changes. Try again in an hour.', values }

  const parsed = ratingSchema.safeParse(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v || undefined])))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check your rating.', values }

  const month = lagosMonth()
  const existing = await myRating(citizen.id, council.state, council.slug, month)
  if (!existing && (await councilsRatedIn(citizen.id, month)) >= MAX_COUNCILS_PER_MONTH) {
    return { error: `You have already rated ${MAX_COUNCILS_PER_MONTH} local governments this month. You can still change those ratings.`, values }
  }
  const { updated } = await saveRating(citizen.id, council.state, council.slug, month, parsed.data)
  redirect(`${councilPath(council)}?msg=${updated ? 'rating_updated' : 'rated'}`)
}
