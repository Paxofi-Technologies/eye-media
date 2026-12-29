import type { Metadata } from 'next'
import Link from 'next/link'
import { ChannelIdent } from '@/components/tv/ChannelIdent'
import { Thumb } from '@/components/tv/Thumb'
import { ProgrammeArt } from '@/components/tv/ProgrammeArt'
import { mergeGuide, nowMarkerIndex } from '@/lib/channel-payload'
import { getDayGuide, getTimetable } from '@/lib/programmes'
import { broadcastDayStart, broadcastStartOf, type DayGuideEntry, type Programme } from '@/lib/timetable'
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

/** A programme on the Eye TV channel. Only the titles are public; the video itself is watched on the channel. */
function ProgrammeRow({ entry, programme, now }: { entry: DayGuideEntry; programme: Programme | undefined; now: number }) {
  const onNow = entry.startsAt <= now && now < entry.endsAt
  const past = entry.endsAt <= now
  const href = entry.programmeSlug ? `/tv/programmes/${entry.programmeSlug}` : null
  return (
    <li
      id={`at-${entry.id}`}
      className={`schedule-row schedule-programme${entry.isNews ? ' is-news' : ''}${onNow ? ' is-now' : ''}${past ? ' is-past' : ''}`}
      aria-current={onNow ? 'true' : undefined}
    >
      <div className="schedule-time">
        <time dateTime={new Date(entry.startsAt).toISOString()}>{formatClock(new Date(entry.startsAt))}</time>
      </div>
      <div className="schedule-thumb programme-tile" aria-hidden="true">
        {programme ? <ProgrammeArt programme={programme} /> : <ChannelIdent />}
      </div>
      <div className="schedule-main">
        <h3>{href ? <Link href={href}>{entry.title}</Link> : entry.title}</h3>
        {entry.episode && <p className="schedule-episode">{entry.episode}</p>}
        <div className="schedule-status">
          {onNow ? <span className="badge badge-live">ON NOW</span> : null}
          <span className="byline">
            until {formatClock(new Date(entry.endsAt))}
            {entry.repeat ? ' · repeat' : ''}
          </span>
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

const PARTS = [
  ['Morning', 0],
  ['Afternoon', 6],
  ['Evening', 12],
  ['Overnight', 18],
] as const

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams
  const now = requestTime()
  // The TV day runs from 06:00, so at 02:00 viewers are still in yesterday's guide.
  const today = lagosDayKey(broadcastDayStart(now))
  const date = isDayKey(sp.date) ? sp.date : today
  const cities = await getScheduleCities()
  const city = sp.city && cities.includes(sp.city) ? sp.city : null

  const start = broadcastStartOf(lagosDayRange(date).start)
  const end = new Date(start.getTime() + 24 * 3_600_000)
  const [events, day, { programmes }] = await Promise.all([getScheduleForRange(start, end, city), getDayGuide(start, now), getTimetable()])
  const bySlug = new Map(programmes.map((p) => [p.slug, p]))
  const byId = new Map(events.map((e) => [e.id, e]))
  const items = mergeGuide(day, events, city)
  const news = items.flatMap((x) => (x.type === 'programme' && x.entry.isNews ? [x.entry] : []))
  const partOf = (at: number) => PARTS.findLastIndex(([, h]) => at >= start.getTime() + h * 3_600_000)
  const marker = nowMarkerIndex(items, now.getTime(), date === today)

  const strip = dateStrip(date, today)

  return (
    <div className="wrap page">
      <div className="schedule-head">
        <div>
          <h1>TV Guide</h1>
          <p className="byline">
            Eye TV programmes and live broadcasts. All times are West Africa Time (Lagos, WAT).{' '}
            <Link href="/tv/channel">Watch Eye TV →</Link> <Link href="/tv/programmes">All programmes →</Link>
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

      {(news.length > 0 || marker !== null) && items.length > 0 && (
        <nav className="guide-jump" aria-label="Jump to">
          {marker !== null && (
            <a className="btn btn-primary" href="#now">
              Jump to now
            </a>
          )}
          {news.length > 0 && <span>News at</span>}
          {news.map((n) => (
            <a key={n.id} className="guide-news" href={`#at-${n.id}`} aria-label={`${n.title}, ${formatClock(new Date(n.startsAt))}`}>
              {formatClock(new Date(n.startsAt))}
            </a>
          ))}
        </nav>
      )}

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
                <ProgrammeRow key={`p-${item.entry.id}`} entry={item.entry} programme={bySlug.get(item.entry.programmeSlug ?? '')} now={now.getTime()} />
              ) : byId.get(item.eventId) ? (
                <ScheduleRow
                  key={`e-${item.eventId}`}
                  event={byId.get(item.eventId)!}
                  phase={eventPhase(byId.get(item.eventId)!, now)}
                  index={i}
                  onChannel={item.onChannel}
                />
              ) : null
            const part = partOf(item.at)
            const heading = part >= 0 && (i === 0 || partOf(items[i - 1]!.at) !== part) && (
              <li key={`part-${part}`} className="guide-part">
                {PARTS[part]![0]}
              </li>
            )
            return [heading, marker === i && <NowLine key="now" at={now} />, row]
          })}
          {marker === items.length && <NowLine at={now} />}
        </ol>
      )}
    </div>
  )
}

function NowLine({ at }: { at: Date }) {
  return (
    <li className="guide-now" id="now" aria-label={`Now, ${formatClock(at)}`}>
      <span>Now · {formatClock(at)}</span>
    </li>
  )
}
