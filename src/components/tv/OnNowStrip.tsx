import Link from 'next/link'
import type { PublicNow } from '@/lib/channel-payload'
import { formatClock } from '@/lib/format'

/** "On Eye TV now" bar for the home page (FR-01, FR-14.9). Server-rendered from the same answer the player uses. */
export function OnNowStrip({ now }: { now: PublicNow | null }) {
  if (!now) return null
  const live = now.state === 'live'
  let label: string
  let detail: string | null = null
  if (now.state === 'off_air') {
    label = 'Eye TV is off air'
    if (now.offAir?.nextOnAirAt) detail = `Back at ${formatClock(new Date(now.offAir.nextOnAirAt))}`
  } else if (now.state === 'starting_soon') {
    label = now.title ?? 'Live coverage'
    detail = now.startingSoonAt ? `Live at ${formatClock(new Date(now.startingSoonAt))}` : 'Starting soon'
  } else {
    label = now.title ?? 'Eye TV selection'
    if (now.endsAt) detail = `until ${formatClock(new Date(now.endsAt))}`
  }
  const next = now.next ? `Next: ${now.next.title} at ${formatClock(new Date(now.next.startsAt))}` : null
  const onAir = now.state !== 'off_air'

  return (
    <div className="wrap on-now-wrap">
      <Link className={`on-now${live ? ' is-live' : ''}`} href={onAir ? '/tv/channel' : '/tv/schedule'}>
        <span className={live ? 'badge badge-live' : 'on-now-tag'}>
          {live && <span className="pulse" />}
          {live ? 'LIVE ON EYE TV' : onAir ? 'ON EYE TV NOW' : 'EYE TV'}
        </span>
        <span className="on-now-title">{label}</span>
        {detail && <span className="on-now-detail">{detail}</span>}
        {next && <span className="on-now-next">{next}</span>}
        <span className="on-now-cta">{onAir ? 'Watch TV →' : 'TV guide →'}</span>
      </Link>
    </div>
  )
}
