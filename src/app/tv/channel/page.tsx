import type { Metadata } from 'next'
import Link from 'next/link'
import { Ambient } from '@/components/tv/Ambient'
import { ChannelPlayer } from '@/components/tv/ChannelPlayer'
import { DayGuide } from '@/components/tv/DayGuide'
import { getChannel } from '@/lib/channel'
import { getPublicNow } from '@/lib/channel-public'
import { getDayGuide } from '@/lib/programmes'
import { requestTime } from '@/lib/schedule'
import { broadcastDayStart } from '@/lib/timetable'

export const metadata: Metadata = {
  title: 'Watch Eye TV',
  description: 'Watch the Eye TV channel: programmes and live coverage from Lagos, on now.',
  alternates: { canonical: '/tv/channel' },
}

export default async function WatchPage() {
  const now = requestTime()
  const start = broadcastDayStart(now)
  const [initial, channel, today, tomorrow] = await Promise.all([
    getPublicNow().catch(() => null),
    getChannel(),
    getDayGuide(start, now),
    getDayGuide(new Date(start.getTime() + 24 * 3_600_000), now),
  ])
  // From what is on now, and on into the next morning when the day is nearly over.
  const upcoming = [...today, ...tomorrow].filter((e) => e.endsAt > now.getTime() || e.eventStatus === 'live').slice(0, 12)

  return (
    <div className="wrap hero channel-page">
      <h1 className="visually-hidden">Watch Eye TV</h1>
      <Ambient source={null} />
      <ChannelPlayer initial={initial} />

      <section className="channel-rail" aria-labelledby="next-h">
        <div className="section-head">
          <h2 id="next-h">Next on Eye TV</h2>
          <Link className="see-all" href="/tv/schedule">
            Full TV guide
          </Link>
        </div>
        <p className="byline">
          {channel.onAirStart === channel.onAirEnd ? 'On air day and night' : `On air ${channel.onAirStart}–${channel.onAirEnd}`} · Lagos time (WAT)
        </p>
        <DayGuide
          entries={upcoming}
          now={now.getTime()}
          empty={
            <>
              <h3>No programmes scheduled yet</h3>
              <p>During on-air hours the channel plays a selection of Eye TV programmes.</p>
            </>
          }
        />
      </section>
    </div>
  )
}
