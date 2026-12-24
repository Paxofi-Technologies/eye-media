import type { Metadata } from 'next'
import Link from 'next/link'
import { FeedList, Pager, shortCategory } from '@/components/FeedList'
import { STATES } from '@/lib/councils'
import { publicCategories, publicFeed } from '@/lib/public-reports'

export const metadata: Metadata = { title: 'Reports', description: 'What people are reporting in their communities across Nigeria, checked by EyeReport editors.' }

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ state?: string; category?: string; page?: string }> }) {
  const sp = await searchParams
  const state = STATES.find((s) => s.slug === sp.state)
  const categories = await publicCategories()
  const category = categories.find((c) => c.slug === sp.category)
  const feed = await publicFeed({ state: state?.state, category: category?.slug, page: Number(sp.page) || 1 })
  const chipHref = (slug?: string) => {
    const q = new URLSearchParams({ ...(state && { state: state.slug }), ...(slug && { category: slug }) }).toString()
    return q ? `/feed?${q}` : '/feed'
  }
  return (
    <div className="wrap section-pad">
      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <h1>Reports</h1>
          <p>What people are reporting in their communities, checked by our editors before publication.</p>
        </div>
        <Link className="btn btn-ghost btn-sm" href="/map">
          See them on the map
        </Link>
      </div>
      <nav className="chips" aria-label="Kind of report">
        <Link href={chipHref()} aria-current={category ? undefined : 'page'}>
          All
        </Link>
        {categories.map((c) => (
          <Link key={c.slug} href={chipHref(c.slug)} aria-current={category?.slug === c.slug ? 'page' : undefined}>
            {shortCategory(c.name)}
          </Link>
        ))}
      </nav>
      <form className="feed-filter inline" method="get" action="/feed">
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
        {category && <input type="hidden" name="category" value={category.slug} />}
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
