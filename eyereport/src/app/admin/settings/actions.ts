'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { recordAudit } from '@/lib/audit'
import { RATINGS_MODES, getSettings, saveSetting } from '@/lib/settings'
import { authorize, NotAllowed } from '@/lib/staff-auth'

const back = (msg: string) => redirect(`/admin/settings?msg=${msg}`)

/** Saves the ratings settings (D39). Administrators only; every change is in the activity log. */
export async function saveRatingSettings(formData: FormData) {
  let me
  try {
    me = await authorize('settings.manage')
  } catch (e) {
    if (e instanceof NotAllowed) back('forbidden')
    throw e
  }
  const mode = String(formData.get('ratingsMode') ?? '')
  const threshold = Number(formData.get('ratingThreshold'))
  if (!(RATINGS_MODES as readonly string[]).includes(mode)) back('bad_mode')
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 1000) back('bad_threshold')
  const before = await getSettings()
  const changes: string[] = []
  if (mode !== before.ratingsMode) {
    await saveSetting('ratings_mode', mode, me!.name)
    changes.push(`Ratings: ${before.ratingsMode} → ${mode}`)
  }
  if (threshold !== before.ratingThreshold) {
    await saveSetting('rating_threshold', String(threshold), me!.name)
    changes.push(`Ratings needed for a score: ${before.ratingThreshold} → ${threshold}`)
  }
  if (!changes.length) back('unchanged')
  await recordAudit(me!, 'settings.changed', { type: 'settings', id: null, label: 'Council ratings' }, changes.join('; '))
  revalidatePath('/', 'layout')
  back('saved')
}

/** Saves who can see government projects (D40). Administrators only; logged. */
export async function saveProjectSettings(formData: FormData) {
  let me
  try {
    me = await authorize('settings.manage')
  } catch (e) {
    if (e instanceof NotAllowed) back('forbidden')
    throw e
  }
  const mode = String(formData.get('projectsMode') ?? '')
  if (!(RATINGS_MODES as readonly string[]).includes(mode)) back('bad_mode')
  const before = (await getSettings()).projectsMode
  if (mode === before) back('unchanged')
  await saveSetting('projects_mode', mode, me!.name)
  await recordAudit(me!, 'settings.changed', { type: 'settings', id: null, label: 'Government projects' }, `Projects: ${before} → ${mode}`)
  revalidatePath('/', 'layout')
  back('saved')
}
