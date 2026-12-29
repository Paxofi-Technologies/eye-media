import type { Metadata } from 'next'
import Link from 'next/link'
import { saveProgramme } from '@/app/admin/programme-actions'
import { KeepForm } from '@/components/admin/KeepForm'
import { Restricted } from '@/components/admin/Restricted'
import { ProgrammeArt } from '@/components/tv/ProgrammeArt'
import { requireStaff } from '@/lib/auth'
import { countEpisodes, loadTimetable } from '@/lib/programmes'
import { can } from '@/lib/rbac'
import { airTimes, timesText, type Programme } from '@/lib/timetable'

export const metadata: Metadata = { title: 'Programmes' }

function ProgrammeForm({ p, position }: { p: Programme | null; position: number }) {
  const id = p?.id ?? 'new'
  return (
    <KeepForm key={JSON.stringify([p, position])} action={saveProgramme}>
      <input type="hidden" name="id" value={p?.id ?? ''} />
      <div className="field">
        <label className="label" htmlFor={`n-${id}`}>Name</label>
        <input id={`n-${id}`} name="name" required maxLength={80} defaultValue={p?.name} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`d-${id}`}>Description</label>
        <textarea id={`d-${id}`} name="description" required maxLength={300} rows={2} defaultValue={p?.description} />
      </div>
      <div className="field-row">
        <div className="field">
          <label className="label" htmlFor={`c-${id}`}>Colour</label>
          <input id={`c-${id}`} name="colour" type="color" defaultValue={p?.colour ?? '#a31111'} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`o-${id}`}>Place in the list</label>
          <input id={`o-${id}`} name="position" type="number" min={1} max={200} required defaultValue={position} />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> Show on the public Programmes page
      </label>
      <label className="check">
        <input type="checkbox" name="isNews" defaultChecked={p?.isNews} /> This is news (staff choose every bulletin; never repeated overnight)
      </label>
      <button className="btn btn-primary" type="submit" style={{ marginTop: 14 }}>
        {p ? 'Save' : 'Add programme'}
      </button>
    </KeepForm>
  )
}

export default async function ProgrammesAdminPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to change the programmes.</Restricted>
  }
  const sp = await searchParams
  const [{ blocks, programmes, byId }, counts] = await Promise.all([loadTimetable(), countEpisodes()])
  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Programmes</h1>
          <div className="sub">Names, descriptions and colours, as viewers see them. To add an episode, choose its programme on the video&apos;s page.</div>
        </div>
        <Link className="btn btn-ghost" href="/tv/programmes" target="_blank">
          View programmes ↗
        </Link>
      </div>
      {sp.notice && <div className="alert alert-success" role="status">{sp.notice.slice(0, 300)}</div>}

      <div className="two-col">
        <section className="form-panel" aria-label="All programmes">
          <ul className="prog-list">
            {programmes.map((p, i) => {
              const n = counts.get(p.id) ?? 0
              return (
                <li key={p.id} data-testid="programme">
                  <details>
                    <summary>
                      <ProgrammeArt programme={p} />
                      <span>
                        <strong>{p.name}</strong>
                        <span className="cell-sub">
                          {timesText(airTimes(p.id, blocks, byId))} · {n} video{n === 1 ? '' : 's'}
                          {p.active ? '' : ' · hidden'}
                        </span>
                      </span>
                      <span className="link-btn">Edit</span>
                    </summary>
                    <ProgrammeForm p={p} position={i + 1} />
                  </details>
                </li>
              )
            })}
          </ul>
        </section>
        <section className="form-panel" aria-label="Add a programme">
          <h2>Add a programme</h2>
          <ProgrammeForm p={null} position={programmes.length + 1} />
        </section>
      </div>
    </>
  )
}
