import type { Metadata } from 'next'
import Link from 'next/link'
import { asc, eq } from 'drizzle-orm'
import { addFallbackItem, moveFallbackItem, removeFallbackItem, saveChannelSettings } from '@/app/admin/channel-actions'
import { Restricted } from '@/components/admin/Restricted'
import { db, schema } from '@/db'
import { requireStaff } from '@/lib/auth'
import { PLAYABILITY_TEXT, videoPlayability } from '@/lib/channel-core'
import { getChannel, getSchedulableVideos, loadVideosLite } from '@/lib/channel'
import { formatDuration } from '@/lib/format'
import { can } from '@/lib/rbac'

export const metadata: Metadata = { title: 'Channel hours & fallback' }

export default async function ChannelSettingsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string; q?: string }> }) {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to manage the Eye TV channel.</Restricted>
  }
  const sp = await searchParams
  const channel = await getChannel()
  const items = await db.select().from(schema.channelFallbackItems).where(eq(schema.channelFallbackItems.channelId, channel.id)).orderBy(asc(schema.channelFallbackItems.position))
  const videos = await loadVideosLite(items.map((i) => i.videoId))
  const options = await getSchedulableVideos((sp.q ?? '').slice(0, 80))
  const total = items.reduce((sum, i) => sum + (videos.get(i.videoId)?.durationSeconds ?? 0), 0)

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>Channel hours &amp; fallback</h1>
          <div className="sub">When Eye TV is on air, and what plays when nothing is scheduled.</div>
        </div>
        <Link className="btn btn-ghost" href="/admin/channel">
          ← Schedule
        </Link>
      </div>
      {sp.notice && <div className="alert alert-success" role="status">{sp.notice.slice(0, 300)}</div>}
      {sp.error && <div className="alert alert-error" role="alert">{sp.error.slice(0, 300)}</div>}

      <div className="two-col">
        <section className="form-panel" aria-label="Fallback playlist">
          <h2>Fallback playlist ({items.length} · {formatDuration(total) ?? '0:00'})</h2>
          <p className="field-hint">Plays in a loop when there is a gap inside on-air hours, or when a scheduled video cannot play. Everyone sees the same item at the same moment.</p>
          {items.length === 0 ? (
            <p className="field-hint">Empty: gaps would show a plain screen. Add at least one cleared video.</p>
          ) : (
            <ol style={{ paddingLeft: 18 }}>
              {items.map((it) => {
                const v = videos.get(it.videoId)
                const p = v ? videoPlayability(v, new Date()) : null
                return (
                  <li key={it.id} style={{ marginBottom: 8 }} data-testid="fallback-item">
                    <div className="action-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <span>
                        {v?.title ?? 'Removed video'} ({formatDuration(v?.durationSeconds)})
                      </span>
                      {p && !p.ok && <span className="field-error">{PLAYABILITY_TEXT[p.reason]}</span>}
                      {(['up', 'down'] as const).map((dir) => (
                        <form action={moveFallbackItem} key={dir}>
                          <input type="hidden" name="id" value={it.id} />
                          <input type="hidden" name="direction" value={dir} />
                          <button className="btn btn-sm btn-ghost" type="submit" aria-label={dir === 'up' ? 'Move earlier' : 'Move later'}>{dir === 'up' ? '↑' : '↓'}</button>
                        </form>
                      ))}
                      <form action={removeFallbackItem}>
                        <input type="hidden" name="id" value={it.id} />
                        <button className="btn btn-sm btn-ghost" type="submit">Remove</button>
                      </form>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
          <form action={addFallbackItem}>
            <div className="field">
              <label className="label" htmlFor="fb-video">Add a video</label>
              <select id="fb-video" name="videoId" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {options.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({formatDuration(v.durationSeconds)})
                  </option>
                ))}
              </select>
            </div>
            <button className="btn btn-ghost" type="submit" disabled={options.length === 0}>Add to fallback</button>
          </form>
        </section>

        <section className="form-panel" aria-label="On-air hours">
          <h2>On-air hours</h2>
          <form action={saveChannelSettings}>
            <div className="field-row">
              <div className="field">
                <label className="label" htmlFor="oa-start">From (Lagos time)</label>
                <input id="oa-start" name="onAirStart" required pattern="\d{1,2}:\d{2}" defaultValue={channel.onAirStart} />
              </div>
              <div className="field">
                <label className="label" htmlFor="oa-end">Until</label>
                <input id="oa-end" name="onAirEnd" required pattern="\d{1,2}:\d{2}" defaultValue={channel.onAirEnd} />
              </div>
            </div>
            <p className="field-hint">Use HH:MM. 24:00 means midnight. An end earlier than the start runs past midnight. Start and end the same means round the clock.</p>
            <div className="field">
              <label className="label" htmlFor="oa-soon">&ldquo;Starting soon&rdquo; for live events (minutes)</label>
              <input id="oa-soon" name="startingSoonMinutes" type="number" min={1} max={60} required defaultValue={channel.startingSoonMinutes} />
              <p className="field-hint">If a live event&apos;s encoder is late, viewers see Starting soon this long, then the fallback.</p>
            </div>
            <div className="field">
              <label className="label" htmlFor="oa-msg">Off air message (optional)</label>
              <textarea id="oa-msg" name="offAirMessage" rows={3} maxLength={300} defaultValue={channel.offAirMessage ?? ''} />
            </div>
            <button className="btn btn-primary" type="submit">Save</button>
          </form>
        </section>
      </div>
    </>
  )
}
