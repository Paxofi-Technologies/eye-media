import type { Metadata } from 'next'
import Link from 'next/link'
import { ChannelIdent } from '@/components/tv/ChannelIdent'
import { Thumb } from '@/components/tv/Thumb'
import { getChannelDay } from '@/lib/channel'
import { lagosDateToStart } from '@/lib/channel-core'
import { mergeGuide, nowMarkerIndex, type GuideEntry } from '@/lib/channel-payload'
import { formatClock, formatDate } from '@/lib/format'
import {
  PHASE_LABELS,
  dateStrip,
  eventPhase,
  isDayKey,
  lagosDayKey,
  lagosDayRange,
  requestTime,
  shiftDay,
  type EventPhase,
} from '@/lib/schedule'
import { getScheduleCities, getScheduleForRange, type PublicLiveEvent } from '@/lib/tv'
import { CityFilter } from './CityFilter'

export const metadata: Metadata = {
  title: 'TV Guide',
  description: 'The Eye TV guide: channel programmes and live broadcasts by day, with live events by city.',
  alternates: { canonical: '/tv/schedule' },
}

type Search = { date?: string; city?: string }

function scheduleHref(date: string, city: string | null) {
  const params = new URLSearchParams({ date })
  if (city) params.set('city', city)
  return `/tv/schedule?${params}`
}

function ScheduleRow({ event, phase, index, onChannel }: { event: PublicLiveEvent; phase: EventPhase; index: number; onChannel: boolean }) {
  const href = phase === 'ended' && event.replaySlug ? `/tv/${event.replaySlug}` : `/tv/live/${event.id}`
  return (
    <li className={`schedule-row phase-${phase}`}>
      <div className="schedule-time">
        <time dateTime={event.startsAt.toISOString()}>{formatClock(event.startsAt)}</time>
      </div>
      <Link className="schedule-thumb" href={href} tabIndex={-1} aria-hidden="true">
        <Thumb
          video={{ providerRef: event.providerRef, muxPublicPlaybackId: phase === 'live' ? event.muxPublicPlaybackId : null }}
          alt={index % 2 === 1}
          chip={phase === 'live' ? null : phase === 'ended' && event.replaySlug ? 'Replay' : null}
          showPlay={phase === 'live' || Boolean(event.replaySlug)}
        />
        {phase === 'live' && (
          <span className="badge badge-live live-card-badge">
            <span className="pulse" />
            LIVE
          </span>
        )}
      </Link>
      <div className="schedule-main">
        <div className="schedule-kicker">
          {[event.categoryName, event.city].filter(Boolean).join(' · ') || 'Eye TV'}
        </div>
        <h3>
          <Link href={href}>{event.title}</Link>
        </h3>
        <div className="schedule-status">
          <span className={phase === 'live' ? 'badge badge-live' : 'badge badge-verified'}>{PHASE_LABELS[phase]}</span>
          {event.venue && <span className="byline">{event.venue}</span>}
          {onChannel && <span className="badge badge-cat">On Eye TV channel</span>}
          {phase === 'ended' && event.replaySlug && (
            <Link className="byline" href={href}>
              Watch replay →
            </Link>
          )}
        </div>
      </div>
      {event.description && <p className="schedule-desc">{event.description}</p>}
    </li>
  )
}

/** A programme on the Eye TV channel. Only the title is public; the video itself is watched on the channel. */
function ProgrammeRow({ entry, now }: { entry: GuideEntry; now: number }) {
  const onNow = entry.startsAt <= now && now < entry.endsAt
  const past = entry.endsAt <= now
  return (
    <li className={`schedule-row schedule-programme${onNow ? ' is-now' : ''}${past ? ' is-past' : ''}`} aria-current={onNow ? 'true' : undefined}>
      <div className="schedule-time">
        <time dateTime={new Date(entry.startsAt).toISOString()}>{formatClock(new Date(entry.startsAt))}</time>
      </div>
      <div className="schedule-thumb programme-tile" aria-hidden="true">
        <ChannelIdent />
      </div>
      <div className="schedule-main">
        <div className="schedule-kicker">Eye TV channel</div>
        <h3>{onNow ? <Link href="/tv/channel">{entry.title}</Link> : entry.title}</h3>
        <div className="schedule-status">
          {onNow ? <span className="badge badge-live">ON NOW</span> : null}
          <span className="byline">until {formatClock(new Date(entry.endsAt))}</span>
          {onNow && (
            <Link className="byline" href="/tv/channel">
              Watch now →
            </Link>
          )}
        </div>
      </div>
    </li>
  )
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams
  const now = requestTime()
  const today = lagosDayKey(now)
  const date = isDayKey(sp.date) ? sp.date : today
  const cities = await getScheduleCities()
  const city = sp.city && cities.includes(sp.city) ? sp.city : null

  const { start, end } = lagosDayRange(date)
  const [events, day] = await Promise.all([getScheduleForRange(start, end, city), getChannelDay(lagosDateToStart(date) ?? start)])
  const byId = new Map(events.map((e) => [e.id, e]))
  const items = mergeGuide(day.entries, events, city)
  const marker = nowMarkerIndex(items, now.getTime(), date === today)

  const strip = dateStrip(date, today)

  return (
    <div className="wrap page">
      <div className="schedule-head">
        <div>
          <h1>TV Guide</h1>
          <p className="byline">
            Eye TV channel programmes and live broadcasts. All times are West Africa Time (Lagos, WAT).{' '}
            <Link href="/tv/channel">Watch Eye TV →</Link>
          </p>
        </div>
        {cities.length > 0 && <CityFilter cities={cities} city={city} date={date} />}
      </div>

      <nav className="date-strip" aria-label="Choose a day">
        <Link className="date-arrow" href={scheduleHref(shiftDay(date, -7), city)} aria-label="Previous week">
          ←
        </Link>
        <ol>
          {strip.map((d) => (
            <li key={d.key}>
              <Link
                href={scheduleHref(d.key, city)}
                aria-current={d.isSelected ? 'date' : undefined}
                className={d.isToday ? 'is-today' : undefined}
              >
                <span className="m">{d.month}</span>
                <span className="d">{d.day}</span>
                <span className="w">{d.weekday}</span>
              </Link>
            </li>
          ))}
        </ol>
        <Link className="date-arrow" href={scheduleHref(shiftDay(date, 7), city)} aria-label="Next week">
          →
        </Link>
      </nav>

      <h2 className="visually-hidden">Broadcasts on {formatDate(start)}</h2>
      {city && <p className="byline guide-note">Showing live events in {city}. Channel programmes are listed when no city is chosen.</p>}
      {items.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 24 }}>
          <h3>Nothing {city ? `in ${city} ` : ''}on this day yet</h3>
          <p>
            Pick another day above
            {city ? (
              <>
                , or <Link href={scheduleHref(date, null)}>show all cities</Link>
              </>
            ) : null}
            .
          </p>
        </div>
      ) : (
        <ol className="schedule-rows guide-rows">
          {items.map((item, i) => {
            const row =
              item.type === 'programme' ? (
                <ProgrammeRow key={`p-${item.entry.id}`} entry={item.entry} now={now.getTime()} />
              ) : byId.get(item.eventId) ? (
                <ScheduleRow
                  key={`e-${item.eventId}`}
                  event={byId.get(item.eventId)!}
                  phase={eventPhase(byId.get(item.eventId)!, now)}
                  index={i}
                  onChannel={item.onChannel}
                />
              ) : null
            return marker === i ? [<NowLine key="now" at={now} />, row] : row
          })}
          {marker === items.length && <NowLine at={now} />}
        </ol>
      )}
    </div>
  )
}

function NowLine({ at }: { at: Date }) {
  return (
    <li className="guide-now" aria-label={`Now, ${formatClock(at)}`}>
      <span>Now · {formatClock(at)}</span>
    </li>
  )
}
