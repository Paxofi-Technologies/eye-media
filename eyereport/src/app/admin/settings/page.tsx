import type { Metadata } from 'next'
import { requireStaff } from '@/lib/staff-auth'
import { getSettings } from '@/lib/settings'
import { saveProjectSettings, saveRatingSettings } from './actions'

export const metadata: Metadata = { title: 'Settings' }

const MESSAGES: Record<string, { kind: 'success' | 'error'; text: string }> = {
  saved: { kind: 'success', text: 'Settings saved.' },
  unchanged: { kind: 'success', text: 'Nothing changed.' },
  forbidden: { kind: 'error', text: 'Only administrators can change settings.' },
  bad_mode: { kind: 'error', text: 'Choose who can see ratings.' },
  bad_threshold: { kind: 'error', text: 'The number of ratings needed must be a whole number from 1 to 1000.' },
}

const MODES = [
  { value: 'off', label: 'Off', help: 'Nobody can see or give ratings. Keep this until the legal review is signed off (ClickUp 2.13).' },
  { value: 'preview', label: 'Preview for staff', help: 'Only signed-in staff see ratings and rankings, to check the pages and wording. Citizens see nothing.' },
  { value: 'public', label: 'Public', help: 'Everyone sees scores and rankings, and signed-in citizens can rate.' },
]

const PROJECT_MODES = [
  { value: 'off', label: 'Off', help: 'Nobody can see or log projects. Keep this until the legal review is signed off (ClickUp 2.13).' },
  { value: 'preview', label: 'Preview for staff', help: 'Only signed-in staff see project pages and the forms, to check them. Citizens see nothing.' },
  { value: 'public', label: 'Public', help: 'Everyone sees published projects, and signed-in citizens can log projects and send evidence.' },
]

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await requireStaff('settings.manage', '/admin/settings')
  const { msg } = await searchParams
  const notice = msg ? MESSAGES[msg] : undefined
  const s = await getSettings()
  return (
    <>
      <h1>Settings</h1>
      <p className="lead">Site settings. Only administrators see this page; every change is recorded in the activity log.</p>
      {notice && (
        <div className={`alert alert-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid="notice">
          {notice.text}
        </div>
      )}
      <form action={saveRatingSettings} className="panel settings-form" data-testid="ratings-settings">
        <h2>Council ratings</h2>
        <fieldset className="field">
          <legend>Who can see and give ratings</legend>
          {MODES.map((m) => (
            <label key={m.value} className="radio-row">
              <input type="radio" name="ratingsMode" value={m.value} defaultChecked={s.ratingsMode === m.value} />
              <span>
                <strong>{m.label}</strong>
                <span className="sub">{m.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="ratingThreshold">Ratings needed before a score is shown</label>
          <input id="ratingThreshold" name="ratingThreshold" type="number" min={1} max={1000} step={1} defaultValue={s.ratingThreshold} required />
          <p className="help">A local government only gets a score, and a place in the rankings, once this many people have rated it in the period. The default is 10.</p>
        </div>
        <button className="btn btn-primary" type="submit">
          Save
        </button>
      </form>
      <form action={saveProjectSettings} className="panel settings-form" data-testid="projects-settings">
        <h2>Government projects</h2>
        <fieldset className="field">
          <legend>Who can see and log projects</legend>
          {PROJECT_MODES.map((m) => (
            <label key={m.value} className="radio-row">
              <input type="radio" name="projectsMode" value={m.value} defaultChecked={s.projectsMode === m.value} />
              <span>
                <strong>{m.label}</strong>
                <span className="sub">{m.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="help">Projects and every update are checked by staff before they appear, whatever this is set to.</p>
        <button className="btn btn-primary" type="submit">
          Save
        </button>
      </form>
    </>
  )
}
