import type { Metadata } from 'next'
import Link from 'next/link'
import { FeedList, Pager } from '@/components/FeedList'
import { STATES } from '@/lib/councils'
import { publicCategories, publicFeed } from '@/lib/public-reports'

export const metadata: Metadata = { title: 'Reports', description: 'What people are reporting in their communities across Nigeria, checked by EyeReport editors.' }

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ state?: string; category?: string; page?: string }> }) {
  const sp = await searchParams
  const state = STATES.find((s) => s.slug === sp.state)
  const categories = await publicCategories()
  const category = categories.find((c) => c.slug === sp.category)
  const feed = await publicFeed({ state: state?.state, category: category?.slug, page: Number(sp.page) || 1 })
  return (
    <div className="wrap section-pad">
      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <p className="kicker">EyeReport</p>
          <h1>Reports</h1>
          <p>What people are reporting in their communities, checked by our editors before publication.</p>
        </div>
        <Link className="btn btn-ghost btn-sm" href="/map">
          See them on the map
        </Link>
      </div>
      <form className="feed-filter" method="get" action="/feed">
        <label>
          State
          <select className="input" name="state" defaultValue={state?.slug ?? ''}>
            <option value="">All of Nigeria</option>
            {STATES.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.state}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kind of report
          <select className="input" name="category" defaultValue={category?.slug ?? ''}>
            <option value="">All kinds</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-ghost btn-sm" type="submit">
          Show
        </button>
      </form>
      {feed.items.length ? (
        <>
          <FeedList items={feed.items} />
          <Pager page={feed.page} hasMore={feed.hasMore} base="/feed" params={{ state: state?.slug, category: category?.slug }} />
        </>
      ) : (
        <div className="empty" data-testid="feed-empty">
          <h2>No published reports {state ? `in ${state.state}` : ''} yet</h2>
          <p>
            Seen something? <Link href="/new">Send a report</Link>.
          </p>
        </div>
      )}
    </div>
  )
}
