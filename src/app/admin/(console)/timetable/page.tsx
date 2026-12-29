import type { Metadata } from 'next'
import Link from 'next/link'
import { saveTimetable } from '@/app/admin/programme-actions'
import { DayStrip } from '@/components/admin/DayStrip'
import { KeepForm } from '@/components/admin/KeepForm'
import { Restricted } from '@/components/admin/Restricted'
import { requireStaff } from '@/lib/auth'
import { formatHm } from '@/lib/channel-core'
import { loadTimetable } from '@/lib/programmes'
import { can } from '@/lib/rbac'
import { requestTime } from '@/lib/schedule'
import { BLOCK_MODES, MODE_LABELS, blockLength, broadcastDayStart, dayBlocks, minutesText } from '@/lib/timetable'

export const metadata: Metadata = { title: 'Daily timetable' }

export default async function TimetablePage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to change the timetable.</Restricted>
  }
  const sp = await searchParams
  const { blocks: raw, programmes, byId } = await loadTimetable()
  const blocks = dayBlocks(raw, byId, broadcastDayStart(requestTime()))
  const own = new Map(raw.map((b) => [b.id, b]))

  const fields = (b: (typeof blocks)[number] | null) => {
    const label = b ? `${b.name}, ${formatHm(b.startsAt)}` : 'the new slot'
    return (
      <>
        <input type="hidden" name="id" value={b?.id ?? ''} />
        <input name="time" inputMode="numeric" placeholder="HH:MM" pattern="([01]?\d|2[0-3]):[0-5]\d" title="A time such as 18:20" autoComplete="off" aria-label={`Start time of ${label}`} defaultValue={b ? formatHm(b.startsAt) : ''} required={Boolean(b)} />
        <select name="programmeId" aria-label={`Programme for ${label}`} defaultValue={b?.programme?.id ?? ''}>
          <option value="">No programme</option>
          {programmes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input name="name" aria-label={`Name shown for ${label}`} maxLength={80} placeholder={b?.programme?.name ?? 'Name shown (optional)'} defaultValue={(b && own.get(b.id)?.name) ?? ''} />
        <select name="mode" aria-label={`What plays in ${label}`} defaultValue={b?.mode ?? 'episode'}>
          {BLOCK_MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </>
    )
  }

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Daily timetable</h1>
          <div className="sub">The same every day, from 06:00. Each slot runs until the next one starts, so there are never gaps or overlaps.</div>
        </div>
        <div className="action-row" style={{ gap: 8 }}>
          <Link className="btn btn-ghost" href="/admin/day">
            Fill the day
          </Link>
          <Link className="btn btn-ghost" href="/tv/schedule" target="_blank">
            View TV guide ↗
          </Link>
        </div>
      </div>
      {sp.notice && <div className="alert alert-success" role="status">{sp.notice.slice(0, 300)}</div>}

      <DayStrip blocks={blocks} />

      <KeepForm key={JSON.stringify(raw)} action={saveTimetable} className="form-panel tt-edit">
        <div className="tt-edit-head" aria-hidden="true">
          <span>Starts</span>
          <span>Programme</span>
          <span>Name shown, if different</span>
          <span>What plays</span>
          <span>Length</span>
          <span>Remove</span>
        </div>
        {blocks.map((b) => (
          <fieldset key={b.id} className="field" data-testid="timetable-row">
            <legend className="visually-hidden">
              {formatHm(b.startsAt)} {b.name}
            </legend>
            {fields(b)}
            <span className="tt-len">{minutesText(blockLength(b))}</span>
            <label className="check">
              <input type="checkbox" name="remove" value={b.id} /> <span>Remove</span>
            </label>
          </fieldset>
        ))}
        <h2>Add a slot</h2>
        <fieldset className="field" data-testid="timetable-new">
          <legend className="visually-hidden">New slot</legend>
          {fields(null)}
        </fieldset>
        <button className="btn btn-primary" type="submit">
          Save timetable
        </button>
      </KeepForm>
    </>
  )
}
