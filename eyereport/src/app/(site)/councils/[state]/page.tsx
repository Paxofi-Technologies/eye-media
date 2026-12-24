import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { councilPath, councilsIn, lcdasOf, stateBySlug } from '@/lib/councils'
import { councilCounts } from '@/lib/public-reports'

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const s = stateBySlug((await params).state)
  return s ? { title: `Local governments in ${s.state}` } : { title: 'Not found' }
}

export default async function StateCouncilsPage({ params }: { params: Promise<{ state: string }> }) {
  const s = stateBySlug((await params).state)
  if (!s) notFound()
  const counts = await councilCounts(s.state)
  const lgas = councilsIn(s.state).filter((c) => c.kind === 'lga')
  const n = (slug: string) => counts.get(`${s.state}|${slug}`) ?? 0
  return (
    <div className="wrap section-pad">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href="/councils">← All states</Link>
      </p>
      <p className="kicker">{s.zone}</p>
      <h1>Local governments in {s.state}</h1>
      <p>
        {lgas.length} local government areas
        {s.state === 'Lagos' ? ' and 37 local council development areas (LCDAs), listed under the LGA they came from' : ''}.
      </p>
      <ul className="council-list" data-testid="councils">
        {lgas.map((c) => {
          const lcdas = lcdasOf(c)
          return (
            <li key={c.slug}>
              <Link href={councilPath(c)}>
                <strong>{c.name}</strong>
                {n(c.slug) > 0 && <span>{n(c.slug)} report{n(c.slug) === 1 ? '' : 's'}</span>}
              </Link>
              {lcdas.length > 0 && (
                <ul>
                  {lcdas.map((l) => (
                    <li key={l.slug}>
                      <Link href={councilPath(l)}>
                        {l.name} LCDA
                        {n(l.slug) > 0 && <span>{n(l.slug)}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
