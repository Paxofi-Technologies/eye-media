import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ZONES } from '@/lib/councils-data'
import { STATES, councilPath, findCouncil } from '@/lib/councils'
import { reportFigures, scoresByCouncil } from '@/lib/council-ratings'
import { AREAS, PERIODS, formatScore, isPeriod, periodMonths, type AreaKey } from '@/lib/ratings'
import { getSettings, ratingsVisible } from '@/lib/settings'

export const metadata: Metadata = { title: 'Local government rankings', description: 'How people rate their local governments, month by month.' }

const SHOW = 200

type Search = { scope?: string; area?: string; period?: string; order?: string }

/**
 * Rankings (SRS FR-18, D39). Only councils with at least the threshold number of ratings in the period are ranked; the
 * rest are counted, not listed, so a council with two ratings never tops or bottoms the table.
 */
export default async function RankingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  if (!(await ratingsVisible())) notFound()
  const sp = await searchParams
  const { ratingThreshold, ratingsMode } = await getSettings()
  const period = isPeriod(sp.period) ? sp.period : 'month'
  const area = AREAS.some((a) => a.key === sp.area) ? (sp.area as AreaKey) : 'overall'
  const low = sp.order === 'low'
  const scope = sp.scope ?? ''
  const zone = ZONES.find((z) => `zone:${z}` === scope)
  const state = STATES.find((s) => `state:${s.slug}` === scope)
  const states = state ? [state.state] : zone ? STATES.filter((s) => s.zone === zone).map((s) => s.state) : undefined

  const [rows, figures] = await Promise.all([scoresByCouncil(periodMonths(period), states, area), reportFigures(states)])
  const ranked = rows
    .filter((r) => r.n >= ratingThreshold && r.score != null)
    .sort((a, b) => (low ? a.score! - b.score! : b.score! - a.score!) || b.n - a.n)
    .map((r) => ({ ...r, c: findCouncil(r.state, r.council) }))
    .filter((r) => r.c)
  const waiting = rows.length - ranked.length
  const where = state ? state.state : zone ? `the ${zone}` : 'Nigeria'
  const areaLabel = area === 'overall' ? 'overall' : AREAS.find((a) => a.key === area)!.label.toLowerCase()

  return (
    <div className="wrap section-pad">
      <p className="kicker">
        Rankings{ratingsMode === 'preview' && <span className="preview-tag"> · Preview: only staff can see this</span>}
      </p>
      <h1>How people rate their local governments</h1>
      <p>
        Scores are the average of what people on EyeReport say, from 1 (very poor) to 5 (very good). A local government is ranked once at least{' '}
        {ratingThreshold} {ratingThreshold === 1 ? 'person has' : 'people have'} rated it in the period. Ratings are opinions, not an official assessment.
      </p>
      <form className="feed-filter" method="get" action="/rankings" data-testid="rank-filters">
        <label>
          Where
          <select className="input" name="scope" defaultValue={scope}>
            <option value="">All of Nigeria</option>
            <optgroup label="Zones">
              {ZONES.map((z) => (
                <option key={z} value={`zone:${z}`}>
                  {z}
                </option>
              ))}
            </optgroup>
            <optgroup label="States">
              {STATES.map((s) => (
                <option key={s.slug} value={`state:${s.slug}`}>
                  {s.state}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label>
          Score
          <select className="input" name="area" defaultValue={area}>
            <option value="overall">Overall</option>
            {AREAS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select className="input" name="period" defaultValue={period}>
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Order
          <select className="input" name="order" defaultValue={low ? 'low' : ''}>
            <option value="">Best first</option>
            <option value="low">Lowest first</option>
          </select>
        </label>
        <button className="btn btn-primary btn-sm" type="submit">
          Show
        </button>
      </form>

      <h2 className="related-head">
        {where}, {areaLabel}, {PERIODS.find((p) => p.key === period)!.label.toLowerCase()}
      </h2>
      {ranked.length ? (
        <div className="table-scroll">
          <table className="rank-table" data-testid="rankings">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Local government</th>
                <th scope="col">Score</th>
                <th scope="col">Ratings</th>
                <th scope="col">
                  <abbr title="Reports published on EyeReport (all time)">Reports</abbr>
                </th>
                <th scope="col">
                  <abbr title="Published reports passed to an agency or resolved">Acted on</abbr>
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.slice(0, SHOW).map((r, i) => {
                const f = figures.get(`${r.state}|${r.council}`)
                return (
                  <tr key={`${r.state}|${r.council}`}>
                    <td>{i + 1}</td>
                    <td>
                      <Link href={councilPath(r.c!)}>{r.c!.name}</Link>
                      <div className="sub">
                        {r.c!.kind === 'lcda' ? 'LCDA, ' : ''}
                        {r.state}
                      </div>
                    </td>
                    <td>
                      <strong>{formatScore(r.score)}</strong>
                    </td>
                    <td>{r.n}</td>
                    <td>{f?.published ?? 0}</td>
                    <td>{f?.actedOn ?? 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty" data-testid="rankings-empty">
          <h2>No local government has enough ratings yet</h2>
          <p>
            Find yours under <Link href="/councils">Local governments</Link> and rate it.
          </p>
        </div>
      )}
      {waiting > 0 && (
        <p className="field-hint" data-testid="rank-waiting">
          {waiting} more {waiting === 1 ? 'local government has' : 'local governments have'} ratings but not yet enough to be ranked.
        </p>
      )}
      {ranked.length > SHOW && <p className="field-hint">Showing the first {SHOW}. Choose a zone or state to see the rest.</p>}
    </div>
  )
}
