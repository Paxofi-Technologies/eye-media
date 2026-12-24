import Link from 'next/link'
import { EyeGlyph } from '@/components/Logo'
import { councilPath, findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { STATUS_LABEL } from '@/lib/report-validation'
import type { FeedItem } from '@/lib/public-reports'

/** Where a public report is: council and state (never the street address). */
export function placeOf(r: { state: string; council: string | null; area: string | null }): string {
  const c = findCouncil(r.state, r.council)
  return [r.area, c?.name, r.state].filter(Boolean).join(', ')
}

function excerpt(s: string, max = 180): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** The category name without its examples in brackets, for tight places. */
export function shortCategory(name: string): string {
  return name.replace(/\s*\(.*\)$/, '')
}

/** Public reports, newest first. */
export function FeedList({ items, showCouncil = true }: { items: FeedItem[]; showCouncil?: boolean }) {
  return (
    <ul className="feed-list" data-testid="feed">
      {items.map((r) => {
        const c = findCouncil(r.state, r.council)
        return (
          <li key={r.reference} className="feed-item">
            {r.photo ? (
              <img src={`/api/media/${r.photo}`} alt="" loading="lazy" className="feed-thumb" />
            ) : (
              <div className="feed-thumb feed-nophoto" aria-hidden="true">
                <EyeGlyph />
              </div>
            )}
            <span className="feed-tag">{shortCategory(r.category)}</span>
            <div className="feed-body">
              <div className="feed-meta">
                {showCouncil && c ? (
                  <Link href={councilPath(c)}>{`${c.name}, ${r.state}`}</Link>
                ) : (
                  <span>{showCouncil ? r.state : r.area || r.state}</span>
                )}
                <span>{formatLagos(r.occurredAt)}</span>
              </div>
              <h3>
                <Link href={`/r/${r.reference}`}>{r.title}</Link>
              </h3>
              <p>{excerpt(r.description)}</p>
              {r.status !== 'published' && <span className={`status-chip ${r.status}`}>{STATUS_LABEL[r.status]}</span>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** "Newer" / "Older" links that keep the other filters. */
export function Pager({ page, hasMore, base, params }: { page: number; hasMore: boolean; base: string; params: Record<string, string | undefined> }) {
  if (page === 1 && !hasMore) return null
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries({ ...params, page: p > 1 ? String(p) : undefined }).filter((e): e is [string, string] => !!e[1]))
    const s = q.toString()
    return s ? `${base}?${s}` : base
  }
  return (
    <nav className="pager" aria-label="More reports">
      {page > 1 ? <Link href={href(page - 1)}>← Newer</Link> : <span />}
      {hasMore && <Link href={href(page + 1)}>Older →</Link>}
    </nav>
  )
}
