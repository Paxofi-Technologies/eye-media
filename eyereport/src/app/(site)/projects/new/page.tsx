import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCitizen } from '@/lib/citizen-auth'
import { findCouncil, stateBySlug } from '@/lib/councils'
import { PROJECT_REF } from '@/lib/projects'
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, MAX_PHOTOS, NG_STATES, toLagosLocal } from '@/lib/report-validation'
import { projectsVisible } from '@/lib/settings'
import { photoStorageReady } from '@/lib/storage'
import { videosEnabled } from '@/lib/mux'
import { NewProjectForm } from '../ProjectForms'

export const metadata: Metadata = { title: 'Log a government project', robots: { index: false, follow: false } }

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ sent?: string; state?: string; council?: string }> }) {
  if (!(await projectsVisible())) notFound()
  const sp = await searchParams
  await requireCitizen('/projects/new')
  if (sp.sent && PROJECT_REF.test(sp.sent)) {
    return (
      <div className="wrap narrow section-pad">
        <div className="alert alert-success" role="status" data-testid="project-sent">
          Thank you. Project <strong>{sp.sent}</strong> is with our team. It appears publicly once they have checked it; you can follow it under{' '}
          <Link href="/dashboard">My reports</Link>.
        </div>
        <p>
          <Link href="/projects">See published projects</Link>
        </p>
      </div>
    )
  }
  const s = sp.state ? stateBySlug(sp.state) : undefined
  const c = s && sp.council ? findCouncil(s.state, sp.council) : null
  const preset = c && (NG_STATES as readonly string[]).includes(c.state) ? { state: c.state, council: c.slug } : {}
  return (
    <div className="wrap narrow section-pad">
      <h1 style={{ fontWeight: 800, margin: '0 0 6px' }}>Log a government project</h1>
      <p className="page-intro">
        A road, borehole, clinic, school, market or drain paid for with public money. Say what was promised and what you can see. Our team checks
        every project and every update before it appears. Stay safe: do not enter building sites or argue with workers to take a photo.
      </p>
      <NewProjectForm states={[...NG_STATES]} now={toLagosLocal(new Date())} maxPhotos={MAX_PHOTOS} photosEnabled={photoStorageReady()} video={{ enabled: videosEnabled(), maxBytes: MAX_VIDEO_BYTES, maxMinutes: MAX_VIDEO_SECONDS / 60 }} preset={preset} />
    </div>
  )
}
