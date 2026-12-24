import type { Metadata } from 'next'
import Link from 'next/link'
import { Restricted } from '@/components/admin/Restricted'
import { requireStaff } from '@/lib/auth'
import { addDays, formatHm, lagosDateString, lagosDateToStart } from '@/lib/channel-core'
import { can } from '@/lib/rbac'
import { concurrentByMinute, formatViewerTime, MINUTE_MS, minuteOf, programmeStats } from '@/lib/viewing'
import { viewingBetween } from '@/lib/viewing-store'

export const metadata: Metadata = { title: 'Channel audience' }
export const dynamic = 'force-dynamic'

const HOUR = 60 * MINUTE_MS
const KIND: Record<string, string> = { program: 'Programme', fallback: 'Fallback', live: 'Live' }
const longDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(d)
const n = (v: number) => v.toLocaleString('en-NG')

/** FR-14.12: concurrent viewers and viewing per programme on the Eye TV channel. Counts only, no personal data. */
export default async function AudiencePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager for channel audience figures.</Restricted>
  }
  const sp = await searchParams
  const at = new Date()
  const today = lagosDateString(at)
  const date = sp.date && lagosDateToStart(sp.date) ? sp.date : today
  const dayStart = lagosDateToStart(date)!
  const dayEnd = addDays(dayStart, 1)

  const rows = await viewingBetween(dayStart, dayEnd)
  const programmes = programmeStats(rows)
  const perMinute = concurrentByMinute(rows)

  // "Now" is the last full minute: the current one is still being counted.
  const lastFull = minuteOf(at.getTime()) - MINUTE_MS
  const watchingNow = date === today ? (perMinute.get(lastFull) ?? 0) : null
  let peak = 0
  let peakAt: number | null = null
  for (const [m, v] of perMinute) if (v > peak) [peak, peakAt] = [v, m]
  const viewerMinutes = rows.reduce((s, r) => s + r.viewers, 0)

  const hours: { start: number; peak: number; viewerMinutes: number }[] = []
  for (let h = dayStart.getTime(); h < dayEnd.getTime(); h += HOUR) {
    let p = 0
    let vm = 0
    for (let m = h; m < h + HOUR; m += MINUTE_MS) {
      const v = perMinute.get(m) ?? 0
      p = Math.max(p, v)
      vm += v
    }
    if (vm > 0) hours.push({ start: h, peak: p, viewerMinutes: vm })
  }

  const prev = lagosDateString(addDays(dayStart, -1))
  const next = lagosDateString(addDays(dayStart, 1))

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Channel audience</h1>
          <div className="sub">How many people watched the Eye TV channel, minute by minute, in Lagos time. Counts only: no viewer is identified.</div>
        </div>
        <div className="action-row" style={{ gap: 8 }}>
          <Link className="btn btn-ghost" href={`/admin/channel?date=${date}`}>
            Channel schedule
          </Link>
        </div>
      </div>

      <div className="day-nav">
        <Link className="btn btn-ghost arrow" href={`/admin/audience?date=${prev}`} aria-label="Previous day">
          ←
        </Link>
        {date < today && (
          <Link className="btn btn-ghost arrow" href={`/admin/audience?date=${next}`} aria-label="Next day">
            →
          </Link>
        )}
        <h2>
          {longDay(dayStart)}
          {date === today ? ', today' : ''}
        </h2>
        {date !== today && (
          <Link className="btn btn-ghost btn-sm" href="/admin/audience">
            Today
          </Link>
        )}
        <form method="get" action="/admin/audience">
          <label className="visually-hidden" htmlFor="aud-date">Date</label>
          <input id="aud-date" type="date" name="date" defaultValue={date} />
          <button className="btn btn-sm btn-ghost" type="submit">Go</button>
        </form>
      </div>

      <div className="stat-cards" data-testid="audience-stats">
        <div className="stat-card">
          <div className="n">{watchingNow == null ? '–' : n(watchingNow)}</div>
          <div className="l">Watching now{watchingNow == null ? '' : ' (last full minute)'}</div>
        </div>
        <div className="stat-card">
          <div className="n">{n(peak)}</div>
          <div className="l">Peak viewers{peakAt != null ? ` at ${formatHm(new Date(peakAt))}` : ''}</div>
        </div>
        <div className="stat-card">
          <div className="n">{formatViewerTime(viewerMinutes)}</div>
          <div className="l">Total watching time</div>
        </div>
        <div className="stat-card">
          <div className="n">{n(programmes.length)}</div>
          <div className="l">Items watched</div>
        </div>
      </div>

      {hours.length > 0 && (
        <section className="form-panel" aria-label="Viewers through the day" style={{ marginBottom: 18 }}>
          <h2>Most viewers at once, each hour</h2>
          <div className="hour-chart">
            {Array.from({ length: 24 }, (_, i) => {
              const h = hours.find((x) => x.start === dayStart.getTime() + i * HOUR)
              const height = h ? Math.max(2, (h.peak / peak) * 100) : 0
              const label = `${String(i).padStart(2, '0')}:00`
              return (
                <div key={i} className={h && h.peak === peak ? 'is-peak' : undefined} tabIndex={h ? 0 : undefined} role={h ? 'img' : undefined} aria-label={h ? `${label}: ${n(h.peak)} viewers` : undefined}>
                  <div className="col">
                    <i style={{ height: `${height}%` }} />
                    {h && (
                      <span className="tip" style={{ bottom: `calc(${height}% + 6px)` }}>
                        {n(h.peak)}
                      </span>
                    )}
                  </div>
                  <span className={i % 6 === 0 ? 'x major' : 'x'}>{String(i).padStart(2, '0')}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="form-panel" aria-label="Viewing per programme">
        <h2>Per programme</h2>
        {programmes.length === 0 ? (
          <p className="field-hint">No viewing recorded for this day.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Watched</th>
                  <th scope="col">Programme</th>
                  <th scope="col">Type</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Viewer-minutes</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Peak</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Average</th>
                </tr>
              </thead>
              <tbody>
                {programmes.map((p) => (
                  <tr key={p.itemKey}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {formatHm(p.firstMinute)}–{formatHm(new Date(p.lastMinute.getTime() + MINUTE_MS))}
                    </td>
                    <td>{p.title ?? 'Eye TV selection'}</td>
                    <td data-label="Type">{KIND[p.state] ?? p.state}</td>
                    <td data-label="Viewer-minutes" style={{ textAlign: 'right' }}>{n(p.viewerMinutes)}</td>
                    <td data-label="Peak" style={{ textAlign: 'right' }}>{n(p.peak)}</td>
                    <td data-label="Average" style={{ textAlign: 'right' }}>{p.average.toLocaleString('en-NG')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="field-hint" style={{ marginTop: 10 }}>
          Average is over the minutes the item had at least one viewer. A viewer counts when their player is playing and the page is open in front of them.
        </p>
      </section>

      {hours.length > 0 && (
        <section className="form-panel" aria-label="Viewing per hour" style={{ marginTop: 20 }}>
          <h2>Per hour</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Hour</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Peak viewers</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Viewer-minutes</th>
                </tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.start}>
                    <td>
                      {formatHm(new Date(h.start))}–{formatHm(new Date(h.start + HOUR))}
                    </td>
                    <td data-label="Peak viewers" style={{ textAlign: 'right' }}>{n(h.peak)}</td>
                    <td data-label="Viewer-minutes" style={{ textAlign: 'right' }}>{n(h.viewerMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}
