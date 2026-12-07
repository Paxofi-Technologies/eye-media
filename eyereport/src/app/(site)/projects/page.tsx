import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pager } from '@/components/FeedList'
import { ProjectList } from '@/components/ProjectList'
import { STATES } from '@/lib/councils'
import { progressCounts, publicProjects } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_TYPE_LABELS, isProgress, isProjectType, type Progress } from '@/lib/projects'
import { getSettings, projectsVisible } from '@/lib/settings'

export const metadata: Metadata = { title: 'Government projects', description: 'Roads, boreholes, clinics and schools, tracked by the people who live near them.' }

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ state?: string; type?: string; progress?: string; page?: string }> }) {
  if (!(await projectsVisible())) notFound()
  const sp = await searchParams
  const state = STATES.find((s) => s.slug === sp.state)
  const type = isProjectType(sp.type) ? sp.type : undefined
  const progress = isProgress(sp.progress) ? sp.progress : undefined
  const [list, counts, { projectsMode }] = await Promise.all([
    publicProjects({ state: state?.state, type, progress, page: Number(sp.page) || 1 }),
    progressCounts({ state: state?.state, type }),
    getSettings(),
  ])
  return (
    <div className="wrap section-pad">
      <p className="kicker">
        Projects{projectsMode === 'preview' && <span className="preview-tag"> · Preview: only staff can see this</span>}
      </p>
      <h1>Government projects</h1>
      <p>
        Roads, boreholes, clinics, schools and markets paid for with public money, followed by the people who live near them. Each status is what the
        latest checked evidence shows.
      </p>
      <div className="council-actions">
        <Link className="btn btn-primary btn-sm" href="/projects/new">
          Log a project
        </Link>
      </div>
      <ul className="progress-summary" data-testid="progress-counts">
        {(Object.keys(PROGRESS_LABELS) as Progress[]).map((k) => (
          <li key={k}>
            <strong>{counts[k] ?? 0}</strong> {PROGRESS_LABELS[k].toLowerCase()}
          </li>
        ))}
      </ul>
      <form className="feed-filter" method="get" action="/projects">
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
          Kind
          <select className="input" name="type" defaultValue={type ?? ''}>
            <option value="">All kinds</option>
            {Object.entries(PROJECT_TYPE_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select className="input" name="progress" defaultValue={progress ?? ''}>
            <option value="">Any status</option>
            {Object.entries(PROGRESS_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary btn-sm" type="submit">
          Show
        </button>
      </form>
      {list.items.length ? (
        <>
          <ProjectList items={list.items} />
          <Pager page={list.page} hasMore={list.hasMore} base="/projects" params={{ state: state?.slug, type, progress }} />
        </>
      ) : (
        <div className="empty" data-testid="projects-empty">
          <h2>No published projects here yet</h2>
          <p>
            Know of a project near you? <Link href="/projects/new">Log it</Link>.
          </p>
        </div>
      )}
    </div>
  )
}
