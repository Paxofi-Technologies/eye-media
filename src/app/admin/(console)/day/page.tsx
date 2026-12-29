import type { Metadata } from 'next'
import Link from 'next/link'
import { fillDay, setBlockEpisode } from '@/app/admin/programme-actions'
import { DayStrip } from '@/components/admin/DayStrip'
import { Restricted } from '@/components/admin/Restricted'
import { requireStaff } from '@/lib/auth'
import { getChannel, loadEventsLite, loadSlots, loadVideosLite } from '@/lib/channel'
import { addDays, lagosDateString, lagosDateToStart, videoPlayability } from '@/lib/channel-core'
import { formatDuration } from '@/lib/format'
import { loadEpisodes, loadTimetable } from '@/lib/programmes'
import { can } from '@/lib/rbac'
import { requestTime } from '@/lib/schedule'
import { blockState, blockTimes, broadcastDayStart, broadcastStartOf, dayBlocks, fitsLength, planDay } from '@/lib/timetable'

export const metadata: Metadata = { title: 'Fill the day' }

const longDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(d)

export default async function FillDayPage({ searchParams }: { searchParams: Promise<{ date?: string; notice?: string; error?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to fill the Eye TV day.</Restricted>
  }
  const sp = await searchParams
  const now = requestTime()
  const today = lagosDateString(broadcastDayStart(now))
  const date = sp.date && lagosDateToStart(sp.date) ? sp.date : today
  const midnight = lagosDateToStart(date)!
  const dayStart = broadcastStartOf(midnight)

  const [channel, table, episodes] = await Promise.all([getChannel(), loadTimetable(), loadEpisodes()])
  const blocks = dayBlocks(table.blocks, table.byId, dayStart)
  const slots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + 48 * 3_600_000))
  const [videos, events] = await Promise.all([
    loadVideosLite(slots.map((s) => s.videoId).filter((x): x is string => !!x)),
    loadEventsLite(slots.map((s) => s.liveEventId).filter((x): x is string => !!x)),
  ])
  const rows = blocks.map((b) => ({ b, ...blockState(b, slots, videos) }))
  const ahead = rows.filter((r) => r.b.endsAt > now)
  const needed = ahead.filter((r) => r.state === 'needed' || r.state === 'problem')
  const ready = ahead.length - needed.length
  const canAdd = new Set(planDay({ blocks, slots, episodes, now }).map((p) => p.blockId)).size

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Fill the day</h1>
          <div className="sub">Choose what plays in each slot of the daily timetable. The TV day runs from 06:00 to 06:00.</div>
        </div>
        <div className="action-row" style={{ gap: 8 }}>
          <form action={fillDay}>
            <input type="hidden" name="date" value={date} />
            <button className="btn btn-primary" type="submit" disabled={!canAdd}>
              {canAdd ? `Fill ${canAdd} empty slot${canAdd === 1 ? '' : 's'}` : 'Nothing to fill'}
            </button>
          </form>
          <Link className="btn btn-ghost" href="/admin/timetable">
            Edit timetable
          </Link>
        </div>
      </div>

      {sp.notice && <div className="alert alert-success" role="status">{sp.notice.slice(0, 300)}</div>}
      {sp.error && <div className="alert alert-error" role="alert">{sp.error.slice(0, 300)}</div>}

      <div className="day-nav">
        <Link className="btn btn-ghost arrow" href={`/admin/day?date=${lagosDateString(addDays(midnight, -1))}`} aria-label="Previous day">
          ←
        </Link>
        <Link className="btn btn-ghost arrow" href={`/admin/day?date=${lagosDateString(addDays(midnight, 1))}`} aria-label="Next day">
          →
        </Link>
        <h2>
          {longDay(midnight)}
          {date === today ? ', today' : ''}
        </h2>
        {ahead.length > 0 && (
          <span className="action-row" style={{ gap: 6 }}>
            <span className="status-pill status-published">{ready} ready</span>
            {needed.length > 0 && <span className="status-pill status-pending">{needed.length} to choose</span>}
          </span>
        )}
        <form method="get" action="/admin/day">
          <label className="visually-hidden" htmlFor="day-date">Date</label>
          <input id="day-date" type="date" name="date" defaultValue={date} />
          <button className="btn btn-sm btn-ghost" type="submit">Go</button>
        </form>
      </div>

      <DayStrip blocks={blocks} />

      <p className="field-hint">
        Filling uses the newest episode that hasn&apos;t aired, or repeats an earlier one. News is never filled for you, so an old bulletin can&apos;t go out by mistake. An empty slot plays the fallback videos.
      </p>

      <ol className="tt-list" data-testid="day-rows">
        {rows.map(({ b, state, slots: here }) => {
          const past = b.endsAt <= now
          const length = b.endsAt.getTime() - b.startsAt.getTime()
          const own = b.programme ? episodes.filter((e) => e.programmeId === b.programme!.id) : []
          const usable = own.map((e) => ({ e, ok: videoPlayability(e, b.endsAt).ok, fits: fitsLength(e, length) }))
          const current = here.find((s) => s.kind === 'video' && s.startsAt >= b.startsAt)
          const names = here.map((s) => (s.videoId ? videos.get(s.videoId)?.title : events.get(s.liveEventId ?? '')?.title) ?? 'Removed item')
          return (
            <li key={b.id} id={`b-${b.id}`} className={`tt-row${past ? ' is-past' : ''}${b.startsAt <= now && now < b.endsAt ? ' is-now' : ''}`} data-state={state}>
              <time dateTime={b.startsAt.toISOString()}>{blockTimes(b)}</time>
              <i className="tt-colour" style={{ background: b.programme?.colour ?? 'var(--border-strong)' }} />
              <strong>{b.name}</strong>
              <div className="tt-what">
                {past || !b.programme || state === 'live' ? (
                  <span>
                    {b.mode === 'replay' && names.length > 1
                      ? `${names.length} repeats, starting with ${names[0]}`
                      : names.length
                        ? names.join(', ')
                        : b.mode === 'filler'
                          ? 'Fallback videos'
                          : b.mode === 'replay' && !past
                            ? 'Fill the day to replay the programmes, without the news'
                            : 'Fallback videos'}
                  </span>
                ) : (
                  <form action={setBlockEpisode} className="field">
                    <input type="hidden" name="date" value={date} />
                    <input type="hidden" name="blockId" value={b.id} />
                    <select name="videoId" aria-label={`Episode for ${b.name}, ${blockTimes(b)}`} defaultValue={current?.videoId ?? ''} key={current?.videoId ?? 'none'}>
                      <option value="">{usable.length ? 'No episode' : 'No episodes yet'}</option>
                      {current && !own.some((e) => e.id === current.videoId) && <option value={current.videoId!}>{names[0]}</option>}
                      {usable.map(({ e, ok, fits }) => (
                        <option key={e.id} value={e.id} disabled={(!ok || !fits) && e.id !== current?.videoId}>
                          {e.title} ({formatDuration(e.durationSeconds) ?? 'no length'}){!ok ? ', not cleared or not ready' : !fits ? ', too long' : ''}
                        </option>
                      ))}
                    </select>
                    <button className="btn btn-sm btn-ghost" type="submit">Save</button>
                  </form>
                )}
              </div>
              <span className="tt-state">
                {past ? null : state === 'live' ? (
                  <span className="status-pill status-live">Live event</span>
                ) : state === 'ready' ? (
                  <span className="status-pill status-published">Ready</span>
                ) : state === 'automatic' ? (
                  <span className="status-pill">Automatic</span>
                ) : (
                  <span className="status-pill status-pending">{state === 'problem' ? 'Can’t play' : b.programme?.isNews ? 'Choose bulletin' : 'Needs episode'}</span>
                )}
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}
