import type { Metadata } from 'next'
import Link from 'next/link'
import { ChannelPlayer } from '@/components/tv/ChannelPlayer'
import { DayGuide } from '@/components/tv/DayGuide'
import { getChannelDay } from '@/lib/channel'
import { lagosDayStart } from '@/lib/channel-core'
import { getPublicNow } from '@/lib/channel-public'
import { formatDate } from '@/lib/format'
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
    <div className="wrap channel-page">
      <h1 className="visually-hidden">Watch Eye TV</h1>
      <ChannelPlayer initial={initial} />

      <section className="section-pad" aria-labelledby="today-h">
        <div className="section-head">
          <h2 id="today-h">Today on Eye TV</h2>
          <Link className="see-all" href="/tv/schedule">
            Full TV guide
          </Link>
        </div>
        <p className="byline">
          {formatDate(now)} · On air {day.channel.onAirStart}–{day.channel.onAirEnd} · All times Lagos (WAT)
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
