import type { Metadata } from 'next'
import Link from 'next/link'
import { and, eq, inArray } from 'drizzle-orm'
import { addLiveSlot, addVideoSlot, copyDay, moveSlot, removeSlot } from '@/app/admin/channel-actions'
import { Restricted } from '@/components/admin/Restricted'
import { db, schema } from '@/db'
import { requireStaff } from '@/lib/auth'
import { addDays, formatHm, lagosDateString, lagosDateToStart, scheduleWarnings } from '@/lib/channel-core'
import { getChannel, getSchedulableVideos, loadEventsLite, loadSlots, loadVideosLite, settingsOf } from '@/lib/channel'
import { formatDuration } from '@/lib/format'
import { can } from '@/lib/rbac'

export const metadata: Metadata = { title: 'Channel schedule' }

const longDay = (d: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(d)
const DAY = 24 * 60 * 60_000

export default async function ChannelAdminPage({ searchParams }: { searchParams: Promise<{ date?: string; q?: string; notice?: string; error?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to schedule the Eye TV channel.</Restricted>
  }
  const sp = await searchParams
  const at = new Date()
  const now = at.getTime()
  const today = lagosDateString(at)
  const date = sp.date && lagosDateToStart(sp.date) ? sp.date : today
  const dayStart = lagosDateToStart(date)!
  const q = (sp.q ?? '').slice(0, 80)

  const channel = await getChannel()
  const settings = settingsOf(channel)
  const slots = await loadSlots(channel.id, dayStart, new Date(dayStart.getTime() + DAY))
  const [videos, events, schedulable] = await Promise.all([
    loadVideosLite(slots.map((s) => s.videoId).filter((x): x is string => !!x)),
    loadEventsLite(slots.map((s) => s.liveEventId).filter((x): x is string => !!x)),
    getSchedulableVideos(q),
  ])
  const warnings = scheduleWarnings({ dayStart, slots, settings, videos, events })
  const warningBySlot = new Map(warnings.filter((w) => w.slotId).map((w) => [w.slotId!, w.message]))

  const slotted = await db.select({ id: schema.channelSlots.liveEventId }).from(schema.channelSlots).where(eq(schema.channelSlots.kind, 'live_event'))
  const slottedIds = slotted.map((s) => s.id).filter((x): x is string => !!x)
  const addable = await db
    .select({ id: schema.liveEvents.id, title: schema.liveEvents.title, startsAt: schema.liveEvents.startsAt })
    .from(schema.liveEvents)
    .where(and(inArray(schema.liveEvents.status, ['scheduled', 'live'])))
  const events2 = addable.filter((e) => !slottedIds.includes(e.id)).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const prev = lagosDateString(addDays(dayStart, -1))
  const next = lagosDateString(addDays(dayStart, 1))
  const total = slots.reduce((sum, s) => sum + (s.endsAt.getTime() - s.startsAt.getTime()), 0)
  const hours = (total / 3_600_000).toFixed(1)

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Channel schedule</h1>
          <div className="sub">
            What Eye TV plays, in Lagos time. {settings.onAirStart === settings.onAirEnd ? 'On air 24 hours' : `On air ${settings.onAirStart}–${settings.onAirEnd}`}; gaps play the fallback playlist.
          </div>
        </div>
        <div className="action-row" style={{ gap: 8 }}>
          <Link className="btn btn-primary" href={`/admin/day?date=${date}`}>
            Fill the day
          </Link>
          <Link className="btn btn-ghost" href="/admin/channel/settings">
            Hours &amp; fallback
          </Link>
          <Link className="btn btn-ghost" href="/tv/channel" target="_blank">
            View channel ↗
          </Link>
        </div>
      </div>

      {sp.notice && <div className="alert alert-success" role="status">{sp.notice.slice(0, 300)}</div>}
      {sp.error && <div className="alert alert-error" role="alert">{sp.error.slice(0, 300)}</div>}

      <div className="day-nav">
        <Link className="btn btn-ghost arrow" href={`/admin/channel?date=${prev}`} aria-label="Previous day">
          ←
        </Link>
        <Link className="btn btn-ghost arrow" href={`/admin/channel?date=${next}`} aria-label="Next day">
          →
        </Link>
        <h2>
          {longDay(dayStart)}
          {date === today ? ', today' : ''}
        </h2>
        <span className="sum">
          {slots.length} item{slots.length === 1 ? '' : 's'}, {hours} hours scheduled
        </span>
        {date !== today && (
          <Link className="btn btn-ghost btn-sm" href="/admin/channel">
            Today
          </Link>
        )}
        <form method="get" action="/admin/channel">
          <label className="visually-hidden" htmlFor="ch-date">Date</label>
          <input id="ch-date" type="date" name="date" defaultValue={date} />
          <button className="btn btn-sm btn-ghost" type="submit">Go</button>
        </form>
      </div>

      {slots.length > 0 && (
        <div className="day-bar" aria-hidden="true">
          <div className="day-bar-track">
            {slots.map((s) => {
              const title = (s.videoId ? videos.get(s.videoId)?.title : events.get(s.liveEventId ?? '')?.title) ?? 'Removed'
              const from = Math.max(0, (s.startsAt.getTime() - dayStart.getTime()) / DAY)
              const to = Math.min(1, (s.endsAt.getTime() - dayStart.getTime()) / DAY)
              const onNow = s.startsAt.getTime() <= now && now < s.endsAt.getTime()
              return (
                <a
                  key={s.id}
                  href={`#slot-${s.id}`}
                  tabIndex={-1}
                  title={`${formatHm(s.startsAt)} ${title}`}
                  className={s.kind === 'live_event' ? 'is-live' : onNow ? 'is-now' : undefined}
                  style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }}
                >
                  {title}
                </a>
              )
            })}
            {date === today && (
              <div className="day-bar-now" style={{ left: `${((now - dayStart.getTime()) / DAY) * 100}%` }}>
                <span />
              </div>
            )}
          </div>
          <div className="day-bar-hours">
            {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
              <span key={h}>{String(h).padStart(2, '0')}:00</span>
            ))}
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="alert alert-info" role="status" data-testid="channel-warnings">
          <strong>Heads-up</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {warnings.map((w, i) => (
              <li key={i}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="two-col">
        <section className="form-panel" aria-label="Schedule for the day">
          <h2>Timeline</h2>
          {slots.length === 0 ? (
            <p className="field-hint">Nothing scheduled for this day yet. Add a programme on the right.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Time (WAT)</th>
                    <th scope="col">Item</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map((s) => {
                    const v = s.videoId ? videos.get(s.videoId) : null
                    const ev = s.liveEventId ? events.get(s.liveEventId) : null
                    const warn = warningBySlot.get(s.id)
                    const spill = lagosDateString(new Date(s.endsAt.getTime() - 1)) !== lagosDateString(s.startsAt)
                    return (
                      <tr key={s.id} id={`slot-${s.id}`} data-testid="channel-slot" className={s.startsAt.getTime() <= now && now < s.endsAt.getTime() ? 'slot-now' : undefined}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatHm(s.startsAt)} – {formatHm(s.endsAt)}
                          {spill ? ' (+1d)' : ''}
                          <div className="cell-sub">
                            {formatDuration(Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 1000))}
                            {s.pinned && <span title="Fixed start time"> · pinned</span>}
                          </div>
                        </td>
                        <td>
                          {s.kind === 'live_event' ? (
                            <>
                              <span className="status-pill status-live">Live event</span> {ev?.title ?? 'Removed event'}
                            </>
                          ) : (
                            <>
                              {v ? <Link href={`/admin/videos/${v.id}`}>{v.title}</Link> : 'Removed video'}
                              {v && <div className="cell-sub">{v.status === 'approved' ? 'Channel only' : 'Also in the archive'}</div>}
                            </>
                          )}
                          {warn && <div className="field-error" role="status">{warn}</div>}
                        </td>
                        <td>
                          <div className="slot-actions">
                            {s.kind === 'video' && !s.pinned && (
                              <>
                                {(['up', 'down'] as const).map((dir) => (
                                  <form action={moveSlot} key={dir}>
                                    <input type="hidden" name="date" value={date} />
                                    <input type="hidden" name="id" value={s.id} />
                                    <input type="hidden" name="direction" value={dir} />
                                    <button className="btn btn-sm btn-ghost" type="submit" aria-label={dir === 'up' ? 'Move earlier' : 'Move later'}>
                                      {dir === 'up' ? '↑' : '↓'}
                                    </button>
                                  </form>
                                ))}
                              </>
                            )}
                            <form action={removeSlot}>
                              <input type="hidden" name="date" value={date} />
                              <input type="hidden" name="id" value={s.id} />
                              <label className="check">
                                <input type="checkbox" name="closeGap" defaultChecked /> Close gap
                              </label>
                              <button className="btn btn-sm btn-ghost" type="submit">Remove</button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div>
          <section className="form-panel" aria-label="Add a programme">
            <h2>Add a programme</h2>
            <form method="get" action="/admin/channel" className="field">
              <input type="hidden" name="date" value={date} />
              <label className="label" htmlFor="ch-q">Find a video</label>
              <div className="action-row" style={{ gap: 6 }}>
                <input id="ch-q" name="q" defaultValue={q} placeholder="Search titles" />
                <button className="btn btn-sm btn-ghost" type="submit">Search</button>
              </div>
            </form>
            <form action={addVideoSlot}>
              <input type="hidden" name="date" value={date} />
              <div className="field">
                <label className="label" htmlFor="ch-video">Video ({schedulable.length}{schedulable.length === 60 ? '+' : ''} ready to air)</label>
                <select id="ch-video" name="videoId" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {schedulable.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} ({formatDuration(v.durationSeconds)}){v.status === 'approved' ? ' · channel only' : ''}
                    </option>
                  ))}
                </select>
                <p className="field-hint">Only approved or published videos with a valid broadcast clearance are listed.</p>
              </div>
              <fieldset className="field" style={{ border: 0, padding: 0 }}>
                <legend className="label">When</legend>
                <label className="check"><input type="radio" name="mode" value="append" defaultChecked /> After the last item of the day</label>
                <label className="check"><input type="radio" name="mode" value="at" /> At an exact time</label>
                <input name="time" type="time" aria-label="Start time" style={{ marginTop: 6 }} />
              </fieldset>
              <button className="btn btn-primary" type="submit" disabled={schedulable.length === 0}>Add to schedule</button>
            </form>
          </section>

          <section className="form-panel" aria-label="Add a live event">
            <h2>Add a live event</h2>
            {events2.length === 0 ? (
              <p className="field-hint">No scheduled or live events waiting. Create one under Live &amp; Schedule first.</p>
            ) : (
              <form action={addLiveSlot}>
                <input type="hidden" name="date" value={date} />
                <div className="field">
                  <label className="label" htmlFor="ch-event">Event</label>
                  <select id="ch-event" name="eventId" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    {events2.map((e) => (
                      <option key={e.id} value={e.id}>
                        {lagosDateString(e.startsAt)} {formatHm(e.startsAt)} · {e.title}
                      </option>
                    ))}
                  </select>
                  <p className="field-hint">The channel switches to the event at its start time if it is on air.</p>
                </div>
                <button className="btn btn-ghost" type="submit">Add live event</button>
              </form>
            )}
          </section>

          <section className="form-panel" aria-label="Copy this day">
            <h2>Copy this day</h2>
            <form action={copyDay}>
              <input type="hidden" name="date" value={date} />
              <div className="field-row">
                <div className="field">
                  <label className="label" htmlFor="ch-to">To</label>
                  <input id="ch-to" type="date" name="to" required defaultValue={next} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="ch-until">Through (optional)</label>
                  <input id="ch-until" type="date" name="until" />
                </div>
              </div>
              <p className="field-hint">Copies the videos at the same times (live events are not copied). To repeat a week, copy a day to the same weekday next week. Items that overlap or are no longer cleared are skipped.</p>
              <button className="btn btn-ghost" type="submit" disabled={slots.length === 0}>Copy</button>
            </form>
          </section>
        </div>
      </div>
    </>
  )
}
