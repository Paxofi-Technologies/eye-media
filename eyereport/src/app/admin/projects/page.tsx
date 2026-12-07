import type { Metadata } from 'next'
import Link from 'next/link'
import { findCouncil } from '@/lib/councils'
import { formatLagos } from '@/lib/format'
import { projectQueue } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_TYPE_LABELS } from '@/lib/projects'
import { getSettings } from '@/lib/settings'
import { requireStaff } from '@/lib/staff-auth'

export const metadata: Metadata = { title: 'Projects' }

const place = (state: string, council: string) => `${findCouncil(state, council)?.name ?? council}, ${state}`

/** Government projects and evidence waiting for a check (D40). Oldest first. */
export default async function ProjectQueuePage() {
  await requireStaff('queue.view', '/admin/projects')
  const [{ newProjects, newUpdates }, settings] = await Promise.all([projectQueue(), getSettings()])
  return (
    <>
      <h1>Projects</h1>
      <p className="lead">
        Government projects people log, and the evidence they send later. Nothing appears publicly until it is checked here. Project pages are
        currently <strong>{settings.projectsMode}</strong> (Settings).
      </p>
      <h2 className="related-head">New projects ({newProjects.length})</h2>
      {newProjects.length ? (
        <div className="table-wrap" style={{ marginBottom: 24 }}>
          <table className="data" data-testid="new-projects">
            <thead>
              <tr>
                <th>Project</th>
                <th>Where</th>
                <th>Sent</th>
              </tr>
            </thead>
            <tbody>
              {newProjects.map((x) => (
                <tr key={x.reference}>
                  <td>
                    <Link className="title" href={`/admin/projects/${x.reference}`}>
                      {x.title}
                    </Link>
                    <div className="sub">
                      {x.reference} · {PROJECT_TYPE_LABELS[x.type]}
                    </div>
                  </td>
                  <td>{place(x.state, x.council)}</td>
                  <td>{formatLagos(x.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="lead">None waiting.</p>
      )}
      <h2 className="related-head">New evidence on published projects ({newUpdates.length})</h2>
      {newUpdates.length ? (
        <div className="table-wrap">
          <table className="data" data-testid="new-updates">
            <thead>
              <tr>
                <th>Project</th>
                <th>Says</th>
                <th>Sent</th>
              </tr>
            </thead>
            <tbody>
              {newUpdates.map((x) => (
                <tr key={x.id}>
                  <td>
                    <Link className="title" href={`/admin/projects/${x.reference}`}>
                      {x.title}
                    </Link>
                    <div className="sub">
                      {x.reference} · {place(x.state, x.council)}
                    </div>
                  </td>
                  <td>{PROGRESS_LABELS[x.progress]}</td>
                  <td>{formatLagos(x.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="lead">None waiting.</p>
      )}
    </>
  )
}
