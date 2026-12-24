import type { Metadata } from 'next'
import Link from 'next/link'
import { Ambient } from '@/components/tv/Ambient'
import { ChannelPlayer } from '@/components/tv/ChannelPlayer'
import { DayGuide } from '@/components/tv/DayGuide'
import { getChannelDay } from '@/lib/channel'
import { lagosDayStart } from '@/lib/channel-core'
import { getPublicNow } from '@/lib/channel-public'
import { requestTime } from '@/lib/schedule'

export const metadata: Metadata = {
  title: 'Watch Eye TV',
  description: 'Watch the Eye TV channel: programmes and live coverage from Lagos, on now.',
  alternates: { canonical: '/tv/channel' },
}

export default async function WatchPage() {
  const now = requestTime()
  const [initial, day] = await Promise.all([getPublicNow().catch(() => null), getChannelDay(lagosDayStart(now))])

  return (
    <div className="wrap hero channel-page">
      <h1 className="visually-hidden">Watch Eye TV</h1>
      <Ambient source={null} />
      <ChannelPlayer initial={initial} />

      <section className="channel-rail" aria-labelledby="today-h">
        <div className="section-head">
          <h2 id="today-h">Today on Eye TV</h2>
          <Link className="see-all" href="/tv/schedule">
            Full TV guide
          </Link>
        </div>
        <p className="byline">
          {day.channel.onAirStart === day.channel.onAirEnd ? 'On air day and night' : `On air ${day.channel.onAirStart}–${day.channel.onAirEnd}`} · Lagos time (WAT)
        </p>
        <DayGuide
          entries={day.entries}
          now={now.getTime()}
          empty={
            <>
              <h3>No programmes scheduled for today yet</h3>
              <p>During on-air hours the channel plays a selection of Eye TV programmes.</p>
            </>
          }
        />
      </section>
    </div>
  )
}
