import type { Metadata } from 'next'
import Link from 'next/link'
import { formatLagos } from '@/lib/format'
import { QUEUE_TABS, type QueueTab } from '@/lib/moderation'
import { NG_STATES, STATUS_LABEL } from '@/lib/report-validation'
import { categories, queue, statusCounts } from '@/lib/staff-reports'
import { requireStaff } from '@/lib/staff-auth'

export const metadata: Metadata = { title: 'Review queue' }

type Search = { tab?: string; category?: string; state?: string; q?: string; page?: string; denied?: string }
const TABS: QueueTab[] = ['open', 'approved', 'public', 'closed', 'all']
const one = (v: unknown) => (typeof v === 'string' ? v : undefined)

export default async function QueuePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff('queue.view', '/admin')
  const sp = await searchParams
  const tab = (TABS as string[]).includes(one(sp.tab) ?? '') ? (sp.tab as QueueTab) : 'open'
  const filter = {
    category: one(sp.category)?.slice(0, 60) || undefined,
    state: (NG_STATES as readonly string[]).includes(one(sp.state) ?? '') ? sp.state : undefined,
    q: one(sp.q)?.slice(0, 80) || undefined,
  }
  const page = Math.min(Math.max(1, Number(sp.page) || 1), 1000)
  const [{ rows, more }, counts, cats] = await Promise.all([queue({ ...filter, tab, page }), statusCounts(filter), categories()])
  const tabCount = (t: QueueTab) =>
    t === 'all' ? Object.values(counts).reduce((a, b) => a + (b ?? 0), 0) : QUEUE_TABS[t].statuses.reduce((a, s) => a + (counts[s] ?? 0), 0)
  const href = (over: Partial<Search>) => {
    const p = new URLSearchParams()
    const merged = { tab, ...filter, page: undefined as string | undefined, ...over }
    for (const [k, v] of Object.entries(merged)) if (v && !(k === 'tab' && v === 'open')) p.set(k, String(v))
    const s = p.toString()
    return s ? `/admin?${s}` : '/admin'
  }

  return (
    <>
      {sp.denied && (
        <div className="alert alert-error" role="alert">
          Your role does not include that page.
        </div>
      )}
      <h1>Review queue</h1>
      <p className="lead">Every report is checked here before anything is published. Oldest open reports come first.</p>

      <nav className="tabs" aria-label="Report status">
        {TABS.map((t) => (
          <Link key={t} href={href({ tab: t })} aria-current={t === tab ? 'page' : undefined}>
            {t === 'all' ? 'All' : QUEUE_TABS[t].label}
            <span className="n">{tabCount(t)}</span>
          </Link>
        ))}
      </nav>

      <form className="filters" method="get" action="/admin" role="search">
        {tab !== 'open' && <input type="hidden" name="tab" value={tab} />}
        <div className="field grow">
          <label htmlFor="q">Reference or title</label>
          <input id="q" name="q" defaultValue={filter.q ?? ''} placeholder="ER-7K4P2Q or words in the title" />
        </div>
        <div className="field">
          <label htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue={filter.category ?? ''}>
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="state">State</label>
          <select id="state" name="state" defaultValue={filter.state ?? ''}>
            <option value="">All states</option>
            {NG_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <button className="btn btn-ghost" type="submit">
          Filter
        </button>
        {(filter.q || filter.category || filter.state) && (
          <Link className="btn btn-ghost" href={href({ q: undefined, category: undefined, state: undefined })}>
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <div className="empty-state">
          <p>{tab === 'open' ? 'Nothing waiting for review.' : 'No reports here.'}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data" data-testid="queue">
            <thead>
              <tr>
                <th>Report</th>
                <th>Category</th>
                <th>Where</th>
                <th>Sent</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.reference}>
                  <td>
                    <Link className="title" href={`/admin/reports/${r.reference}`}>
                      {r.title}
                    </Link>
                    <div className="sub mono">{r.reference}</div>
                  </td>
                  <td>
                    {r.category}
                    {r.group === 'election' && <div className="sub">Election</div>}
                  </td>
                  <td>
                    {r.state}
                    {r.area && <div className="sub">{r.area}</div>}
                  </td>
                  <td>{formatLagos(r.createdAt)}</td>
                  <td>
                    <span className={`status-chip ${r.status}`}>{STATUS_LABEL[r.status]}</span>
                    {r.reviewer && <div className="sub">{r.reviewer}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(page > 1 || more) && (
        <nav className="pager" aria-label="Pages">
          {page > 1 && (
            <Link className="pager-btn" href={href({ page: String(page - 1) })}>
              Previous
            </Link>
          )}
          <span className="pager-num">Page {page}</span>
          {more && (
            <Link className="pager-btn" href={href({ page: String(page + 1) })}>
              Next
            </Link>
          )}
        </nav>
      )}
    </>
  )
}
