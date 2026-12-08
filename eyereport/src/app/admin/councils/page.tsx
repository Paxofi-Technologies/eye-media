import type { Metadata } from 'next'
import Link from 'next/link'
import { count, eq, isNull, and } from 'drizzle-orm'
import { db, schema } from '@/db'
import { FACT_LABELS, describePeriod, formatFact } from '@/lib/council-facts'
import { recentFacts } from '@/lib/council-facts-data'
import { councilLabel, councilsIn, findCouncil, stateBySlug, STATES } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { requireStaff } from '@/lib/staff-auth'

export const metadata: Metadata = { title: 'Council figures' }

/** Where editors keep each council's chairman, population and allocations up to date (D41). */
export default async function CouncilFiguresPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  await requireStaff('directory.edit', '/admin/councils')
  const s = stateBySlug((await searchParams).state ?? '')
  const f = schema.councilFacts
  const [recent, counts] = await Promise.all([
    recentFacts(20),
    s
      ? db
          .select({ council: f.council, n: count() })
          .from(f)
          .where(and(eq(f.state, s.state), isNull(f.withdrawnAt)))
          .groupBy(f.council)
      : Promise.resolve([]),
  ])
  const n = new Map(counts.map((c) => [c.council, Number(c.n)]))
  return (
    <>
      <h1>Council figures</h1>
      <p className="lead">
        Chairman, population and monthly federal allocation for each local government. Every figure needs a source and the date it was true; nothing
        is overwritten, and each change is in the activity log. Use official sources (state electoral commissions, the National Population
        Commission, the monthly FAAC reports), never other websites&apos; tables.
      </p>
      <p className="row-actions" style={{ marginBottom: 18 }}>
        <Link className="btn btn-ghost btn-sm" href="/admin/councils/import">
          Import a CSV file
        </Link>
        <a className="btn btn-ghost btn-sm" href="/admin/councils/template" download>
          Download a template with every local government
        </a>
      </p>
      <form className="filters" method="get" action="/admin/councils">
        <div className="field">
          <label htmlFor="state">State</label>
          <select className="input" id="state" name="state" defaultValue={s?.slug ?? ''}>
            <option value="" disabled>
              Choose a state
            </option>
            {STATES.map((x) => (
              <option key={x.slug} value={x.slug}>
                {x.state}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-primary btn-sm" type="submit">
          Show
        </button>
      </form>
      {s && (
        <div className="table-wrap" style={{ marginBottom: 24 }}>
          <table className="data" data-testid="council-table">
            <thead>
              <tr>
                <th>Local government</th>
                <th>Figures</th>
              </tr>
            </thead>
            <tbody>
              {councilsIn(s.state).map((c) => (
                <tr key={c.slug}>
                  <td>
                    <Link className="title" href={`/admin/councils/${c.stateSlug}/${c.slug}`}>
                      {councilLabel(c)}
                    </Link>
                  </td>
                  <td>{n.get(c.slug) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2 className="related-head">Latest changes</h2>
      {recent.length ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Local government</th>
                <th>Figure</th>
                <th>Entered</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => {
                const c = findCouncil(r.state, r.council)
                return (
                  <tr key={r.id} className={r.withdrawnAt ? 'inactive' : undefined}>
                    <td>{c ? <Link href={`/admin/councils/${c.stateSlug}/${c.slug}`}>{c.name}</Link> : r.council}, {r.state}</td>
                    <td>
                      {FACT_LABELS[r.kind]}
                      {r.period ? ` (${describePeriod(r.period)})` : ''}: <strong>{formatFact(r.kind, r.value)}</strong>
                      {r.withdrawnAt && <div className="sub">Withdrawn</div>}
                    </td>
                    <td>
                      {formatLagos(r.createdAt)}
                      <div className="sub">{r.createdByName}</div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="lead">No figures yet.</p>
      )}
    </>
  )
}
