import type { Metadata } from 'next'
import Link from 'next/link'
import { ProgrammeArt } from '@/components/tv/ProgrammeArt'
import { getTimetable } from '@/lib/programmes'
import { airTimes, timesText } from '@/lib/timetable'

export const metadata: Metadata = {
  title: 'Programmes',
  description: 'All the programmes on Eye TV, and when to watch them.',
  alternates: { canonical: '/tv/programmes' },
}

export default async function ProgrammesPage() {
  const { blocks, programmes, byId } = await getTimetable()
  const shown = programmes.filter((p) => p.active)
  return (
    <div className="wrap page">
      <div className="schedule-head">
        <div>
          <h1>Programmes</h1>
          <p className="byline">
            Everything on Eye TV, and when to watch it. <Link href="/tv/schedule">TV guide →</Link>
          </p>
        </div>
      </div>
      {shown.length === 0 ? (
        <div className="empty-state">
          <h3>Programmes are coming soon</h3>
        </div>
      ) : (
        <ul className="programme-grid">
          {shown.map((p) => (
            <li key={p.id}>
              <Link className="card programme-card" href={`/tv/programmes/${p.slug}`}>
                <ProgrammeArt programme={p} />
                <h2>{p.name}</h2>
                <p>{p.description}</p>
                <span className="programme-when">{timesText(airTimes(p.id, blocks, byId))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
