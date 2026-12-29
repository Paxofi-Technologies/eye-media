import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ProgrammeArt } from '@/components/tv/ProgrammeArt'
import { VideoCard } from '@/components/tv/VideoCard'
import { getTimetable } from '@/lib/programmes'
import { airTimes, minutesText } from '@/lib/timetable'
import { getProgrammeVideos } from '@/lib/tv'

type Props = { params: Promise<{ slug: string }> }

async function find(slug: string) {
  const table = await getTimetable()
  return { table, programme: table.programmes.find((p) => p.slug === slug && p.active) }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { programme } = await find((await params).slug)
  if (!programme) return { title: 'Programme not found' }
  return { title: programme.name, description: `${programme.name} on Eye TV: ${programme.description}.`, alternates: { canonical: `/tv/programmes/${programme.slug}` } }
}

export default async function ProgrammePage({ params }: Props) {
  const { table, programme } = await find((await params).slug)
  if (!programme) notFound()
  const times = airTimes(programme.id, table.blocks, table.byId)
  const episodes = await getProgrammeVideos(programme.id, 24)
  return (
    <div className="wrap page">
      <header className="programme-hero">
        <ProgrammeArt programme={programme} />
        <div>
          <h1>{programme.name}</h1>
          <p>{programme.description}</p>
          <Link className="btn btn-primary" href="/tv/channel">
            Watch Eye TV now
          </Link>
        </div>
      </header>

      {times.length > 0 && (
        <section className="programme-section" aria-labelledby="when-h">
          <h2 id="when-h">When it&apos;s on, every day</h2>
          <ul className="programme-times">
            {times.map((t) => (
              <li key={t.id}>
                {t.time}
                <small>
                  {t.name === programme.name ? minutesText(t.minutes) : t.name.replace(/^EYE TV /, '')}
                  {t.repeat ? ', repeat' : ''}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="programme-section" aria-labelledby="eps-h">
        <h2 id="eps-h">Episodes</h2>
        {episodes.length ? (
          <div className="programme-grid">
            {episodes.map((v, i) => (
              <VideoCard key={v.id} video={v} index={i} />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>No episodes to watch here yet</h3>
            <p>
              {times.length ? 'Watch it on Eye TV at the times above, or see ' : 'See '}
              <Link href="/tv/schedule">the TV guide</Link>.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
