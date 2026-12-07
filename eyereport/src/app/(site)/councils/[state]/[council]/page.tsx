import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FeedList, Pager } from '@/components/FeedList'
import { ReportMap } from '@/components/ReportMap'
import { councilLabel, councilPath, findCouncil, lcdasOf, stateBySlug } from '@/lib/councils'
import { mapPoints, publicFeed } from '@/lib/public-reports'

function resolve(stateSlug: string, councilSlug: string) {
  const s = stateBySlug(stateSlug)
  return s ? findCouncil(s.state, councilSlug) : null
}

export async function generateMetadata({ params }: { params: Promise<{ state: string; council: string }> }): Promise<Metadata> {
  const { state, council } = await params
  const c = resolve(state, council)
  return c ? { title: `${councilLabel(c)}, ${c.state}`, description: `What people are reporting in ${c.name}, ${c.state}.` } : { title: 'Not found' }
}

/**
 * A council page (SRS FR-15, FR-19). An LGA's page also shows the reports of the LCDAs created from it. Council figures
 * (chairman, population, allocation), ratings and projects join this page in later steps (ClickUp 2.9 to 2.12).
 */
export default async function CouncilPage({ params, searchParams }: { params: Promise<{ state: string; council: string }>; searchParams: Promise<{ page?: string }> }) {
  const { state, council } = await params
  const c = resolve(state, council)
  if (!c) notFound()
  const lcdas = lcdasOf(c)
  const parent = c.parent ? findCouncil(c.state, c.parent) : null
  const councils = [c.slug, ...lcdas.map((l) => l.slug)]
  const [feed, points] = await Promise.all([
    publicFeed({ state: c.state, councils, page: Number((await searchParams).page) || 1 }),
    mapPoints({ state: c.state, councils }),
  ])
  return (
    <div className="wrap section-pad">
      <p style={{ margin: '0 0 16px' }}>
        <Link href={`/councils/${c.stateSlug}`}>← {c.state}</Link>
      </p>
      <p className="kicker">
        {c.kind === 'lga' ? 'Local government area' : 'Local council development area'} · {c.state} · {c.zone}
      </p>
      <h1 data-testid="council-name">{c.name}</h1>
      {parent && (
        <p>
          Created from <Link href={councilPath(parent)}>{parent.name} LGA</Link>.
        </p>
      )}
      {lcdas.length > 0 && (
        <p>
          Includes the LCDAs:{' '}
          {lcdas.map((l, i) => (
            <span key={l.slug}>
              {i > 0 && ', '}
              <Link href={councilPath(l)}>{l.name}</Link>
            </span>
          ))}
          .
        </p>
      )}
      <div className="council-actions">
        <Link className="btn btn-primary btn-sm" href="/new">
          Report something here
        </Link>
      </div>

      <h2 className="related-head">Reports{lcdas.length ? ` in ${c.name} and its LCDAs` : ''}</h2>
      {points.length > 0 && <ReportMap points={points} label={`Map of published reports in ${c.name}`} />}
      {feed.items.length ? (
        <>
          <FeedList items={feed.items} showCouncil={lcdas.length > 0} />
          <Pager page={feed.page} hasMore={feed.hasMore} base={councilPath(c)} params={{}} />
        </>
      ) : (
        <div className="empty" data-testid="feed-empty">
          <h2>No published reports here yet</h2>
          <p>
            Seen something in {c.name}? <Link href="/new">Send a report</Link>.
          </p>
        </div>
      )}
    </div>
  )
}
