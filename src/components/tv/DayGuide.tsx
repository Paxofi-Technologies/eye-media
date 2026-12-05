import Link from 'next/link'
import type { GuideEntry } from '@/lib/channel-payload'
import { formatClock } from '@/lib/format'

/** One day of the Eye TV channel: programmes and live events in time order, with the current item marked. */
export function DayGuide({ entries, now, empty }: { entries: GuideEntry[]; now: number; empty: React.ReactNode }) {
  if (!entries.length) return <div className="empty-state">{empty}</div>
  return (
    <ol className="day-guide">
      {entries.map((e) => {
        // A live event that overruns its slot is still on (the channel stays with it until it ends).
        const liveOverrun = e.kind === 'live_event' && e.eventStatus === 'live' && e.startsAt <= now
        const onNow = liveOverrun || (e.startsAt <= now && now < e.endsAt)
        const past = !onNow && e.endsAt <= now
        const title = e.kind === 'live_event' && e.liveEventId ? <Link href={`/tv/live/${e.liveEventId}`}>{e.title}</Link> : e.title
        return (
          <li
            key={e.id}
            className={`day-guide-row${onNow ? ' is-now' : ''}${past ? ' is-past' : ''}${e.replaced ? ' is-replaced' : ''}`}
            aria-current={onNow ? 'true' : undefined}
          >
            <time dateTime={new Date(e.startsAt).toISOString()}>{formatClock(new Date(e.startsAt))}</time>
            <div>
              <div className="day-guide-title">{title}</div>
              <div className="day-guide-meta">
                {onNow && (
                  <span className="badge badge-live">
                    {e.kind === 'live_event' && e.eventStatus === 'live' ? (
                      <>
                        <span className="pulse" />
                        LIVE
                      </>
                    ) : (
                      'ON NOW'
                    )}
                  </span>
                )}
                {!onNow && e.kind === 'live_event' && <span className="badge badge-cat">Live event</span>}
                <span>{liveOverrun && now >= e.endsAt ? 'running over schedule' : `until ${formatClock(new Date(e.endsAt))}`}</span>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
