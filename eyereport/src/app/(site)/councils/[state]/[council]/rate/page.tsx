import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCitizen } from '@/lib/citizen-auth'
import { councilLabel, councilPath, findCouncil, stateBySlug } from '@/lib/councils'
import { councilsRatedIn, myRating } from '@/lib/council-ratings'
import { AREA_KEYS, MAX_COUNCILS_PER_MONTH, MIN_AREAS_RATED, lagosMonth, monthLabel } from '@/lib/ratings'
import { ratingsVisible } from '@/lib/settings'
import { RateForm } from './RateForm'

export const metadata: Metadata = { title: 'Rate your local government', robots: { index: false } }

/** Rate a council for this month (SRS FR-16, D39). */
export default async function RatePage({ params }: { params: Promise<{ state: string; council: string }> }) {
  const p = await params
  const s = stateBySlug(p.state)
  const c = s ? findCouncil(s.state, p.council) : null
  if (!c || !(await ratingsVisible())) notFound()
  const citizen = await requireCitizen(`${councilPath(c)}/rate`)
  const month = lagosMonth()
  const [mine, rated] = await Promise.all([myRating(citizen.id, c.state, c.slug, month), councilsRatedIn(citizen.id, month)])
  const full = !mine && rated >= MAX_COUNCILS_PER_MONTH
  const initial = mine
    ? { ...Object.fromEntries(AREA_KEYS.map((k) => [k, mine[k] == null ? '0' : String(mine[k])])), comment: mine.comment ?? '' }
    : {}

  return (
    <div className="wrap section-pad narrow">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href={councilPath(c)}>← {c.name}</Link>
      </p>
      <p className="kicker">Rate · {monthLabel(month)}</p>
      <h1>
        How is {councilLabel(c)} doing?
      </h1>
      <p>
        Rate each area from 1 (very poor) to 5 (very good) for {monthLabel(month)}, based on what you have seen yourself. Rate at least {MIN_AREAS_RATED}{' '}
        areas and choose &ldquo;Not sure&rdquo; for the rest. Your name is never shown with your rating.
      </p>
      <p className="field-hint">
        You can rate up to {MAX_COUNCILS_PER_MONTH} local governments each month, and change a rating until the month ends.
        {mine && ' You have already rated this one this month: saving again replaces it.'}
      </p>
      {full ? (
        <div className="alert alert-info" data-testid="rate-full">
          You have already rated {MAX_COUNCILS_PER_MONTH} local governments this month. You can rate again from the 1st of next month.
        </div>
      ) : (
        <RateForm stateSlug={c.stateSlug} council={c.slug} initial={initial} updating={!!mine} />
      )}
    </div>
  )
}
