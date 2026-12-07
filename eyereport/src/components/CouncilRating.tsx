import Link from 'next/link'
import { councilPath, type Council } from '@/lib/councils'
import { approvedComments, councilScore } from '@/lib/council-ratings'
import { AREAS, PERIODS, formatScore, monthLabel, periodMonths, type PeriodKey } from '@/lib/ratings'
import { getSettings } from '@/lib/settings'

/**
 * A council's citizen rating (SRS FR-16, D39): shown only once enough people have rated it in the period, so a handful
 * of ratings cannot paint a council good or bad. Comments are shown without names, after a moderator has checked them.
 */
export async function CouncilRating({ council, period }: { council: Council; period: PeriodKey }) {
  const { ratingThreshold, ratingsMode } = await getSettings()
  const months = periodMonths(period)
  const [score, comments] = await Promise.all([councilScore(council.state, [council.slug], months), approvedComments(council.state, [council.slug], 6)])
  const enough = score.n >= ratingThreshold
  const base = councilPath(council)
  return (
    <section className="rating" aria-labelledby="rating-head" data-testid="council-rating">
      <h2 className="related-head" id="rating-head">
        Citizen rating{ratingsMode === 'preview' && <span className="preview-tag"> · Preview: only staff can see this</span>}
      </h2>
      <nav className="tabs-inline" aria-label="Rating period">
        {PERIODS.map((p) => (
          <Link key={p.key} href={p.key === 'month' ? base : `${base}?period=${p.key}`} aria-current={p.key === period ? 'page' : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>
      {enough ? (
        <div className="rating-grid">
          <div className="rating-overall">
            <strong data-testid="rating-overall">{formatScore(score.overall)}</strong>
            <span>out of 5</span>
            <small data-testid="rating-count">
              from {score.n} {score.n === 1 ? 'person' : 'people'}
            </small>
          </div>
          <ul className="rating-bars">
            {AREAS.map((a) => {
              const v = score.areas[a.key]
              return (
                <li key={a.key}>
                  <span className="rating-label">{a.label}</span>
                  <span className="rating-bar" aria-hidden="true">
                    <span style={{ width: `${v == null ? 0 : (v / 5) * 100}%` }} />
                  </span>
                  <span className="rating-value">{formatScore(v)}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <p className="rating-wait" data-testid="rating-wait">
          Not enough ratings yet for {period === 'year' ? 'the last 12 months' : monthLabel(months[0]!)}: a score appears once {ratingThreshold}{' '}
          {ratingThreshold === 1 ? 'person has' : 'people have'} rated {council.name} ({score.n} so far).
        </p>
      )}
      <div className="council-actions">
        <Link className="btn btn-primary btn-sm" href={`${base}/rate`} data-testid="rate-link">
          Rate {council.name}
        </Link>{' '}
        <Link className="btn btn-ghost btn-sm" href="/rankings">
          See rankings
        </Link>
      </div>
      {comments.length > 0 && (
        <>
          <h3 className="rating-comments-head">What people say</h3>
          <ul className="rating-comments" data-testid="rating-comments">
            {comments.map((x) => (
              <li key={x.id}>
                <p>{x.comment}</p>
                <small>{monthLabel(x.month)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="field-hint">
        Ratings are opinions of people who use EyeReport, not an official assessment. Each person can rate a local government once a month.
      </p>
    </section>
  )
}
