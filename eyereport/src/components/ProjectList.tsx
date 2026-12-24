import Link from 'next/link'
import { EyeGlyph } from '@/components/Logo'
import { councilPath, findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import type { ProjectItem } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_TYPE_LABELS, type Progress } from '@/lib/projects'

export function ProgressBadge({ progress }: { progress: Progress | null }) {
  return <span className={`progress-badge progress-${progress ?? 'none'}`}>{progress ? PROGRESS_LABELS[progress] : 'No evidence yet'}</span>
}

/** Published government projects (D40), each with its current status. */
export function ProjectList({ items, showCouncil = true }: { items: ProjectItem[]; showCouncil?: boolean }) {
  return (
    <ul className="feed-list" data-testid="projects">
      {items.map((x) => {
        const c = findCouncil(x.state, x.council)
        return (
          <li key={x.reference} className="feed-item">
            {x.photo ? <img className="feed-thumb" src={`/api/media/${x.photo}`} alt="" loading="lazy" /> : <div className="feed-thumb feed-nophoto" aria-hidden="true">
                <EyeGlyph />
              </div>}
            <span className="feed-tag">{PROJECT_TYPE_LABELS[x.type]}</span>
            <div className="feed-body">
              <p className="feed-meta">
                <ProgressBadge progress={x.progress} />
              </p>
              <h3>
                <Link href={`/projects/${x.reference}`}>{x.title}</Link>
              </h3>
              <p className="feed-meta">
                <span>{x.locationText}</span>
                {showCouncil && c && (
                  <Link href={councilPath(c)}>
                    {c.name}, {x.state}
                  </Link>
                )}
                {x.progressAt && <span>Last seen {formatLagos(x.progressAt)}</span>}
              </p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
