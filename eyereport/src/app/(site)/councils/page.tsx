import type { Metadata } from 'next'
import Link from 'next/link'
import { COUNCILS, STATES } from '@/lib/councils'
import { ZONES } from '@/lib/councils-data'
import { stateCounts } from '@/lib/public-reports'

export const metadata: Metadata = { title: 'Local governments', description: "Reports for each of Nigeria's 774 local government areas and Lagos's LCDAs." }

export default async function CouncilsPage() {
  const counts = await stateCounts()
  return (
    <div className="wrap section-pad">
      <p className="kicker">EyeReport</p>
      <h1>Local governments</h1>
      <p style={{ maxWidth: 680 }}>
        Every one of Nigeria&apos;s 774 local government areas, and Lagos&apos;s 37 local council development areas, has a page with what people
        report there. Choose a state.
      </p>
      {ZONES.map((zone) => (
        <section key={zone} className="zone">
          <h2 className="related-head">{zone}</h2>
          <ul className="state-grid" data-testid="states">
            {STATES.filter((s) => s.zone === zone).map((s) => (
              <li key={s.slug}>
                <Link href={`/councils/${s.slug}`}>
                  <strong>{s.state}</strong>
                  <span>
                    {COUNCILS.filter((c) => c.state === s.state && c.kind === 'lga').length} LGAs
                    {counts.get(s.state) ? ` · ${counts.get(s.state)} report${counts.get(s.state) === 1 ? '' : 's'}` : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
